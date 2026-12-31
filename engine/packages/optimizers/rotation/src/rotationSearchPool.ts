import type { SteadyWorker } from '@genshin-optimizer/common/util'
import {
  beginLargeRun,
  deviceMemoryGb,
  errorFrom,
  followSharedMemory,
  isMemoryShared,
  isOutOfMemory,
  noteOutOfMemory,
  steadyWorker,
  WORKER_AGAIN_MS,
  workerFailure,
} from '@genshin-optimizer/common/util'
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  followKqmRuns,
  isKqmRunning,
  kqmSimGear,
  kqmTeamOverrides,
  releaseKqmBuilders,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
} from '@genshin-optimizer/engine/sim'
import type { Snapshot } from '@genshin-optimizer/engine/team'
import { databaseSnapshot } from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import { yieldTask } from '@genshin-optimizer/gi/solver'
import type { RotationScore } from './rotationCandidate'
import type { OpenerPlay } from './rotationFirst'
import type {
  RotationPlayOptions,
  RotationSearchSetup,
} from './rotationSearchScore'
import { rotationScorer } from './rotationSearchScore'

/*
 * A rotation search plays thousands of rotations (10 to 40 ms each), so they are played in a pool
 * of workers, each with a copy of the page's database and its own player (`rotationScorer`, whose
 * kept stats and damage then serve the rotations it plays). Without workers (tests, or one that
 * fails to load) they are played here, one at a time.
 */

/** A rotation to play, and how */
export interface RotationPlay extends RotationPlayOptions {
  text: string
}

/**
 * Plays rotations with the search's builds, several at once; `stop` ends it early (the rotations
 * not played yet are undefined); `opener`: played with them instead of the setup's
 */
export type RotationScorer = (
  texts: string[],
  stop?: () => boolean,
  opener?: OpenerPlay
) => Promise<(RotationScore | undefined)[]>

export type RotationSearchCommand =
  | ({ type: 'data' } & Snapshot)
  | { type: 'setup'; key: string; setup: RotationSearchSetup }
  | {
      type: 'play'
      id: number
      key: string
      dataKey: string
      plays: RotationPlay[]
    }
export type RotationSearchReply =
  | { type: 'played'; id: number; scores: (RotationScore | undefined)[] }
  | { type: 'missing'; id: number }
  | { type: 'error'; id: number; message: string }

/** The builds a KQM rotation search plays with: a KQM result's, as they played the rotation */
export type RotationSearchBase = Pick<
  KqmResult,
  'builds' | 'constellations' | 'played'
>

/**
 * A KQM rotation search's setup: the KQM tab's saved opener, timing and frame data, and `base`'s
 * builds as the KQM tab plays the rotation with them
 */
export function kqmRotationSearchSetup(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  names: RotationMember[],
  teamOpt: TeamOpt,
  base: RotationSearchBase,
  saved: {
    opener: string
    timing: RotationTimingSettings
    frameData: FrameData
  }
): RotationSearchSetup {
  return {
    teamId,
    gender,
    names,
    teamOpt,
    ...saved,
    constellations: base.constellations,
    gear: Object.fromEntries(
      Object.entries(base.builds).map(([k, b]) => [k, kqmSimGear(b!)])
    ) as Partial<Record<CharacterKey, ReturnType<typeof kqmSimGear>>>,
    overrides: kqmTeamOverrides(database, teamId, teamOpt, base),
  }
}

/** Rotations of a list sent to a worker at once */
const RUN = 6

const cores = () => globalThis.navigator?.hardwareConcurrency || 4
/**
 * Workers for a search: every core but the page's, fewer on a device with less memory (each takes
 * some 200 MB; in GB, as the browser rounds it). One with 8 cores may have no more than 8 GB, where
 * the browser doesn't say, and has no more than 5 of them play while builds are found.
 */
export function rotationSearchThreads() {
  const memory = deviceMemoryGb() ?? 8
  const enough = memory > 8 || cores() > 8 ? 8 : 5
  const most = memory >= 8 ? enough : memory >= 4 ? 3 : 1
  return Math.max(1, Math.min(cores() - 1, most))
}

interface Slot {
  worker: SteadyWorker
  /** It has answered: its file loaded */
  answered?: boolean
  dataKey?: string
  /** The builds it plays with (`Side.key`) */
  setupKey?: string
  run?: Run
}
/** One player's side of the pool: its builds, as the workers get them or as they are played here */
interface Side {
  key: string
  setup: RotationSearchSetup
  released: boolean
  here?: ReturnType<typeof rotationScorer>
}
interface Run {
  id: number
  side: Side
  plays: RotationPlay[]
  /** Not worth playing any more */
  stop?: () => boolean
  done: (scores: (RotationScore | undefined)[]) => void
}

let nextId = 1

export interface RotationSearchPlayer {
  /** Plays a rotation, once a thread is free; undefined: it can't be played, or it ended */
  play: (play: RotationPlay) => Promise<RotationScore | undefined>
  score: RotationScorer
  /** The threads playing: the workers', or 1 when they could not start */
  threads: () => number
  release: () => void
}

/** The workers of a search: they go on, warm, from one set of builds to the next */
export interface RotationSearchPool {
  /** Plays rotations with `setup`'s builds (one player at a time: each has the workers' caches) */
  player: (setup: RotationSearchSetup) => RotationSearchPlayer
  /**
   * At most so many of its threads play at once, the others left to other work (none given: all
   * do; 0: what is asked waits). With `letGo` those left over end, and start again once needed: a
   * device with little memory has it for the other work.
   */
  limit: (threads?: number, letGo?: boolean) => void
  /**
   * The browser ran out of memory: it has half as many threads from now on, and those left over by
   * a `limit` end. False: it has a single one.
   */
  spare: () => boolean
  threads: () => number
  release: () => void
}

/** The pools of the page's searches, told when one more starts or ends */
const pools = new Set<() => void>()
const tellPools = () => {
  for (const adapt of pools) adapt()
}

/**
 * The workers that play a search's rotations (the database copied once), till `release` ends them.
 * Beside another search or a KQM run it has a third of them, also beside one in another tab of its
 * process: Chrome gives the pages there and all their workers 4 GB together, whatever the device has.
 */
export function rotationSearchPool(
  database: ArtCharDatabase,
  given = rotationSearchThreads()
): RotationSearchPool {
  let threads = given
  let slots: Slot[] = []
  let broken = typeof Worker === 'undefined'
  let released = false
  let snapshot: Snapshot | undefined
  let most = threads
  /** The workers left over end instead of waiting */
  let lean = false
  /** What `limit` asked for */
  let limited = threads
  let letsGo = false
  const queue: Run[] = []

  const cancelRun = (run: Run) => run.done(run.plays.map(() => undefined))
  const isOver = (run: Run) => released || run.side.released || !!run.stop?.()
  const runHere = async (run: Run) => {
    const { side } = run
    const scores: (RotationScore | undefined)[] = []
    for (const { text, ...options } of run.plays) {
      await yieldTask()
      try {
        const play = () => {
          side.here ??= rotationScorer(database, side.setup)
          return side.here(text, options)
        }
        scores.push(isOver(run) ? undefined : play())
      } catch {
        scores.push(undefined)
      }
    }
    run.done(scores)
  }
  // (a worker that fails gets one replacement: the dev server, loading thousands of modules for
  // several workers at once, can fail one now and then)
  let replacements = threads
  /** The workers there can be: those that failed for good are not started again */
  let able = threads
  /** One is asked for again, or will be, as the file of one did not load */
  let again: ReturnType<typeof setTimeout> | undefined
  let asked: SteadyWorker | undefined
  /** Their file did not load, so far */
  let missing: unknown
  const make = () =>
    steadyWorker(
      () =>
        // @ts-expect-error TS1470 (this library is typed as CommonJS; the bundler loads it as a module)
        new Worker(new URL('./rotationSearch.worker.ts', import.meta.url), {
          type: 'module',
        })
    )
  const add = (worker: SteadyWorker) => {
    const slot: Slot = { worker }
    worker.onmessage = ({ data }: MessageEvent<RotationSearchReply>) =>
      onReply(slot, data)
    worker.onerror = (e) => {
      e.preventDefault?.()
      const failure = errorFrom(
        workerFailure(e, 'A play worker could not start')
      )
      lost(slot, failure, slot.answered || !!e.message)
    }
    worker.onmessageerror = () =>
      lost(slot, new Error('Could not read what a play worker found'), true)
    slots.push(slot)
  }
  const spawn = () => {
    try {
      add(make())
    } catch {
      // (no worker: played without it)
      able--
    }
  }
  /** Starts the workers that may play now, those there already go on */
  const start = () => {
    if (broken || slots.length >= most) return
    // Release idle KQM builder workers first so two large worker pools don't stack in Chrome's V8 cage
    if (!slots.length) releaseKqmBuilders(0)
    while (slots.length < Math.min(most, able)) spawn()
    if (!slots.length) playAllHere()
  }
  /** Ends the idle workers there are too many of */
  const trim = () => {
    for (const slot of slots.slice().reverse()) {
      if (slots.length <= most) return
      if (slot.run) continue
      slot.worker.terminate()
      slots = slots.filter((s) => s !== slot)
    }
  }
  /**
   * A worker failed: its rotations go to the others (here when none is left). `loads`: its file
   * did; otherwise a replacement's would not either, until later. One for which there was too
   * little memory gets none: that would take as much
   */
  const lost = (slot: Slot, failure: unknown, loads: boolean) => {
    if (loads) console.warn('A rotation search lost a worker:', failure)
    else missing = failure
    // (several run out at once: those too many as it is say nothing about the others)
    const isLeftOver = slots.length > threads
    slot.worker.terminate()
    slots = slots.filter((s) => s !== slot)
    if (slot.run) queue.unshift(slot.run)
    if (!loads) askAgain()
    const isSpared = isOutOfMemory(failure) && (isLeftOver || spare())
    if (!isSpared && (!loads || replacements-- <= 0)) able--
    if (!able) return playAllHere()
    start()
    dispatch()
  }
  const playAllHere = () => {
    broken = true
    for (const run of queue.splice(0)) void runHere(run)
  }
  /** Until one answers, as with a connection that was lost: the next rotations are for all of them */
  const askAgain = () => {
    again ??= setTimeout(() => {
      const worker = make()
      asked = worker
      worker.onmessage = () => {
        again = undefined
        asked = undefined
        missing = undefined
        broken = false
        able = threads
        add(worker)
        start()
        trim()
      }
      worker.onerror = (e) => {
        e.preventDefault?.()
        worker.terminate()
        again = undefined
        if (!e.message) askAgain()
      }
      // (it says that it misses the builds)
      worker.postMessage({
        type: 'play',
        id: 0,
        key: '',
        dataKey: '',
        plays: [],
      } satisfies RotationSearchCommand)
    }, WORKER_AGAIN_MS)
  }
  const send = (slot: Slot, run: Run) => {
    const { key, setup } = run.side
    slot.run = run
    snapshot ??= databaseSnapshot(database, {
      teamId: setup.teamId,
      artifacts: setup.play === 'team' ? 'team' : 'none',
    })
    if (slot.dataKey !== snapshot.key) {
      slot.worker.postMessage({
        type: 'data',
        ...snapshot,
      } satisfies RotationSearchCommand)
      slot.dataKey = snapshot.key
      slot.setupKey = undefined
    }
    if (slot.setupKey !== key) {
      slot.worker.postMessage({
        type: 'setup',
        key,
        setup,
      } satisfies RotationSearchCommand)
      slot.setupKey = key
    }
    slot.worker.postMessage({
      type: 'play',
      id: run.id,
      key,
      dataKey: snapshot.key,
      plays: run.plays,
    } satisfies RotationSearchCommand)
  }
  const dispatch = () => {
    let free = most - slots.filter((slot) => slot.run).length
    for (const slot of slots) {
      if (free <= 0) return
      if (slot.run) continue
      let run = queue.shift()
      while (run && isOver(run)) {
        cancelRun(run)
        run = queue.shift()
      }
      if (!run) return
      try {
        send(slot, run)
      } catch (failure) {
        return lost(slot, failure, true)
      }
      free--
    }
  }
  const onReply = (slot: Slot, reply: RotationSearchReply) => {
    slot.answered = true
    const run = slot.run
    slot.run = undefined
    if (run?.id === reply.id) {
      if (reply.type === 'played') run.done(reply.scores)
      else if (reply.type === 'missing') {
        slot.dataKey = undefined
        queue.unshift(run)
      } else void runHere(run)
    } else if (run) slot.run = run
    if (lean) trim()
    dispatch()
  }
  const adapt = () => {
    const isShared = pools.size > 1 || isKqmRunning() || isMemoryShared()
    most = isShared ? Math.min(limited, Math.ceil(threads / 3)) : limited
    lean = letsGo || isShared || threads < given
    if (lean) trim()
    if (queue.length) start()
    dispatch()
  }
  const spare = () => {
    noteOutOfMemory()
    if (threads === 1) return false
    threads = Math.ceil(threads / 2)
    able = Math.min(able, threads)
    limited = Math.min(limited, threads)
    adapt()
    return true
  }
  pools.add(adapt)
  const unfollow = followKqmRuns(adapt)
  const unfollowTabs = followSharedMemory(adapt)
  const end = beginLargeRun()
  tellPools()
  const playing = () => (broken ? 1 : Math.min(most, slots.length || threads))

  return {
    player: (setup) => {
      const side: Side = {
        key: `${Date.now()}:${nextId++}`,
        setup,
        released: false,
      }
      const playAll = (plays: RotationPlay[], stop?: () => boolean) =>
        new Promise<(RotationScore | undefined)[]>((done) => {
          const run: Run = { id: nextId++, side, plays, stop, done }
          if (released || side.released) return cancelRun(run)
          start()
          if (broken) void runHere(run)
          else {
            queue.push(run)
            dispatch()
          }
        })
      return {
        play: async (play) => (await playAll([play]))[0],
        score: async (texts, stop, opener) => {
          const runs: Promise<(RotationScore | undefined)[]>[] = []
          for (let at = 0; at < texts.length; at += RUN) {
            const plays = texts
              .slice(at, at + RUN)
              .map((text) => ({ text, ...(opener && { opener }) }))
            runs.push(playAll(plays, stop))
          }
          return (await Promise.all(runs)).flat()
        },
        threads: playing,
        // (what a worker is at is played to its end: it stays warm for the next player)
        release: () => {
          side.released = true
          for (const run of queue.filter((own) => own.side === side)) {
            queue.splice(queue.indexOf(run), 1)
            cancelRun(run)
          }
        },
      }
    },
    limit: (count = threads, letGo = false) => {
      limited = Math.max(0, Math.min(threads, count))
      letsGo = letGo
      adapt()
    },
    spare,
    threads: playing,
    release: () => {
      released = true
      unfollow()
      unfollowTabs()
      end()
      if (pools.delete(adapt)) tellPools()
      clearTimeout(again)
      asked?.terminate()
      if (broken && missing)
        console.warn('A rotation search had no workers:', missing)
      const running = slots.flatMap((s) => (s.run ? [s.run] : []))
      for (const slot of slots) slot.worker.terminate()
      slots = []
      for (const run of [...running, ...queue.splice(0)]) cancelRun(run)
    },
  }
}
