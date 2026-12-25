import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import {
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
import type {
  OpenerPlay,
  RotationPlayOptions,
  RotationSearchSetup,
} from './rotationSearchScore'
import { rotationScorer } from './rotationSearchScore'

/*
 * A rotation search plays thousands of rotations (~40 ms each), so they are played in a pool of
 * workers, each with a copy of the page's database and its own player (`rotationScorer`, whose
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
 * Workers for a search: every core but the page's, fewer on a device with less memory (each
 * holds the game data and a database copy; in GB, as the browser rounds it)
 */
export function rotationSearchThreads() {
  const memory =
    (globalThis.navigator as { deviceMemory?: number } | undefined)
      ?.deviceMemory ?? 8
  const most = memory >= 8 ? 8 : memory >= 4 ? 3 : 1
  return Math.max(1, Math.min(cores() - 1, most))
}

interface Slot {
  worker: Worker
  dataKey?: string
  setupKey?: string
  run?: Run
}
interface Run {
  id: number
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

/**
 * The player of one search: it plays rotations with `setup`'s builds in workers (the database
 * copied once), till `release` ends them
 */
export function rotationSearchPlayer(
  database: ArtCharDatabase,
  setup: RotationSearchSetup,
  threads = rotationSearchThreads()
): RotationSearchPlayer {
  const setupKey = `${Date.now()}:${nextId++}`
  let slots: Slot[] = []
  let broken = typeof Worker === 'undefined'
  let released = false
  let snapshot: Snapshot | undefined
  let here: ReturnType<typeof rotationScorer> | undefined
  const queue: Run[] = []

  const cancelRun = (run: Run) => run.done(run.plays.map(() => undefined))
  const runHere = async (run: Run) => {
    here ??= rotationScorer(database, setup)
    const scores: (RotationScore | undefined)[] = []
    for (const { text, ...options } of run.plays) {
      await yieldTask()
      try {
        scores.push(released || run.stop?.() ? undefined : here(text, options))
      } catch {
        scores.push(undefined)
      }
    }
    run.done(scores)
  }
  // (a worker that fails gets one replacement: the dev server, loading thousands of modules for
  // several workers at once, can fail one now and then)
  let replacements = threads
  const spawn = () => {
    try {
      const worker = new Worker(
        // @ts-expect-error TS1470 (this library is typed as CommonJS; the bundler loads it as a module)
        new URL('./rotationSearch.worker.ts', import.meta.url),
        { type: 'module' }
      )
      const slot: Slot = { worker }
      worker.onmessage = ({ data }: MessageEvent<RotationSearchReply>) =>
        onReply(slot, data)
      worker.onerror = (e) => {
        e.preventDefault?.()
        lost(slot)
      }
      slots.push(slot)
    } catch {
      // (no worker: played without it)
    }
  }
  const start = () => {
    if (slots.length || broken) return
    // Release idle KQM builder workers first so two large worker pools don't stack in Chrome's V8 cage
    releaseKqmBuilders(0)
    for (let i = 0; i < threads; i++) spawn()
    if (!slots.length) playAllHere()
  }
  /** A worker failed: its rotations go to the others (here when none is left) */
  const lost = (slot: Slot) => {
    slot.worker.terminate()
    slots = slots.filter((s) => s !== slot)
    if (slot.run) queue.unshift(slot.run)
    if (replacements-- > 0) spawn()
    if (!slots.length) playAllHere()
    else dispatch()
  }
  const playAllHere = () => {
    broken = true
    for (const run of queue.splice(0)) void runHere(run)
  }
  const send = (slot: Slot, run: Run) => {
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
    if (slot.setupKey !== setupKey) {
      slot.worker.postMessage({
        type: 'setup',
        key: setupKey,
        setup,
      } satisfies RotationSearchCommand)
      slot.setupKey = setupKey
    }
    slot.worker.postMessage({
      type: 'play',
      id: run.id,
      key: setupKey,
      dataKey: snapshot.key,
      plays: run.plays,
    } satisfies RotationSearchCommand)
  }
  const dispatch = () => {
    for (const slot of slots) {
      if (slot.run) continue
      let run = queue.shift()
      while (run?.stop?.()) {
        cancelRun(run)
        run = queue.shift()
      }
      if (!run) return
      send(slot, run)
    }
  }
  const onReply = (slot: Slot, reply: RotationSearchReply) => {
    const run = slot.run
    slot.run = undefined
    if (!run || run.id !== reply.id) return dispatch()
    if (reply.type === 'played') run.done(reply.scores)
    else if (reply.type === 'missing') {
      slot.dataKey = undefined
      queue.unshift(run)
    } else void runHere(run)
    dispatch()
  }

  const playAll = (plays: RotationPlay[], stop?: () => boolean) =>
    new Promise<(RotationScore | undefined)[]>((done) => {
      if (released) {
        done(plays.map(() => undefined))
        return
      }
      start()
      const run: Run = { id: nextId++, plays, stop, done }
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
    threads: () => (broken ? 1 : slots.length || threads),
    release: () => {
      released = true
      const running = slots.flatMap((s) => (s.run ? [s.run] : []))
      for (const slot of slots) slot.worker.terminate()
      slots = []
      for (const run of [...running, ...queue.splice(0)]) cancelRun(run)
    },
  }
}
