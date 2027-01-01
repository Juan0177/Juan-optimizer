import type { PostedError, SteadyWorker } from '@genshin-optimizer/common/util'
import {
  errorFrom,
  steadyWorker,
  workerFailure,
} from '@genshin-optimizer/common/util'
import type { ClimbJob } from './rotationClimbJobs'
import { ClimbSessions } from './rotationClimbJobs'
import type { ClimbAnswer, ClimbTurn } from './rotationClimbSession'
import type { RotationSearchJob } from './rotationRules'

/*
 * What to play next takes a search's climb 2 to 3 ms a play, and now and then a few tens (all
 * changes of a new best rotation written out): in a worker, so the page stays free, one for a whole
 * search with the climb and the first rotations looked for beside it. Without one (tests, or one
 * that fails to load) they climb here.
 */

export type ClimbCommand =
  | { type: 'start'; id: number; job: ClimbJob; line: number }
  | { type: 'turn'; id: number; turn: ClimbTurn }
  | { type: 'end'; id: number }
export type ClimbReply =
  | { type: 'answer'; id: number; answer: ClimbAnswer }
  | ({ type: 'error'; id: number } & PostedError)

/** A climb, wherever it runs: one turn at a time */
export interface ClimbHost {
  turn: (turn: ClimbTurn) => Promise<ClimbAnswer>
  release: () => void
}

/** The thread climbs run in, several of them side by side */
export interface ClimbThread {
  /** Starts a climb, which keeps `line` plays out at once */
  start: (job: ClimbJob, line: number) => ClimbHost
  release: () => void
}

interface Asked {
  turn: ClimbTurn
  resolve: (answer: ClimbAnswer) => void
  reject: (error: Error) => void
}
interface Climbing {
  id: number
  job: ClimbJob
  line: number
  /** It climbs here: no worker, or none that loaded */
  isHere?: boolean
  asked?: Asked
}

export function climbThread(): ClimbThread {
  const climbs = new Map<number, Climbing>()
  const here = new ClimbSessions()
  let nextId = 1
  let worker: SteadyWorker | undefined
  let answered = false
  const post = (command: ClimbCommand) => worker?.postMessage(command)
  const playHere = (own: Climbing, turn: ClimbTurn) => {
    if (!own.isHere) here.start(own.id, own.job, own.line)
    own.isHere = true
    return here.turn(own.id, turn)
  }
  const stop = () => {
    worker?.terminate()
    worker = undefined
  }
  try {
    worker =
      typeof Worker === 'undefined'
        ? undefined
        : steadyWorker(
            () =>
              new Worker(
                // @ts-expect-error TS1470 (this library is typed as CommonJS; the bundler loads it as a module)
                new URL('./rotationClimb.worker.ts', import.meta.url),
                { type: 'module' }
              )
          )
  } catch {
    // (no worker: they climb here)
  }
  if (worker) {
    worker.onmessage = ({ data }: MessageEvent<ClimbReply>) => {
      const own = climbs.get(data.id)
      const asked = own?.asked
      if (own) own.asked = undefined
      if (data.type === 'answer') {
        answered = true
        asked?.resolve(data.answer)
      } else asked?.reject(errorFrom(data))
    }
    const fail = (failure: Error) => {
      stop()
      if (!answered) console.warn('A search goes on on the page:', failure)
      for (const own of climbs.values()) {
        const { asked } = own
        own.asked = undefined
        if (!asked) continue
        // (one that never loaded has told nothing yet: its climbs start here instead)
        if (answered) asked.reject(failure)
        else asked.resolve(playHere(own, asked.turn))
      }
    }
    worker.onerror = (e) => {
      e.preventDefault?.()
      fail(errorFrom(workerFailure(e, 'The search stopped working.')))
    }
    worker.onmessageerror = () =>
      fail(new Error('Could not read what to play next'))
  }
  return {
    start: (job, line) => {
      const id = nextId++
      const own: Climbing = { id, job, line }
      climbs.set(id, own)
      post({ type: 'start', id, job, line })
      return {
        turn: (turn) =>
          worker && !own.isHere
            ? new Promise((resolve, reject) => {
                own.asked = { turn, resolve, reject }
                post({ type: 'turn', id, turn })
              })
            : Promise.resolve().then(() => playHere(own, turn)),
        release: () => {
          climbs.delete(id)
          here.end(id)
          post({ type: 'end', id })
          own.asked?.resolve({ plays: [], values: [] })
          own.asked = undefined
        },
      }
    },
    release: () => {
      stop()
      for (const { asked } of climbs.values())
        asked?.resolve({ plays: [], values: [] })
      climbs.clear()
    },
  }
}

/**
 * The likeliest `most` rotations of a team with nothing written (`startRotations`): the thread
 * plays its members' kits for them, which would hold the page up
 */
export async function likelyRotations(
  thread: ClimbThread,
  team: Pick<RotationSearchJob, 'members' | 'main' | 'bursts'>,
  most: number
): Promise<string[]> {
  const starts = thread.start({ starts: team }, most)
  try {
    const { plays } = await starts.turn({ played: [] })
    return plays.map(({ text }) => text)
  } finally {
    starts.release()
  }
}
