import type { ClimbAnswer, ClimbTurn } from './rotationClimbSession'
import { ClimbSession } from './rotationClimbSession'
import type { RotationSearchJob } from './rotationRules'

/*
 * What to play next takes a search's climb 2 to 3 ms a play, and now and then a few tens (all
 * changes of a new best rotation written out): in a worker, so the page stays free. Without one
 * (tests, or one that fails to load) it climbs here.
 */

export type ClimbCommand =
  | { type: 'start'; job: RotationSearchJob; line: number }
  | { type: 'turn'; turn: ClimbTurn }
export type ClimbReply =
  | { type: 'answer'; answer: ClimbAnswer }
  | { type: 'error'; message: string }

/** A climb, wherever it runs: one turn at a time */
export interface ClimbHost {
  turn: (turn: ClimbTurn) => Promise<ClimbAnswer>
  release: () => void
}

/** Starts a search's climb, which keeps `line` plays out at once */
export function startClimb(job: RotationSearchJob, line: number): ClimbHost {
  let here: ClimbSession | undefined
  const playHere = (turn: ClimbTurn) => {
    here ??= new ClimbSession(job, line)
    return here.turn(turn)
  }
  let worker: Worker | undefined
  try {
    worker =
      typeof Worker === 'undefined'
        ? undefined
        : new Worker(
            // @ts-expect-error TS1470 (this library is typed as CommonJS; the bundler loads it as a module)
            new URL('./rotationClimb.worker.ts', import.meta.url),
            { type: 'module' }
          )
  } catch {
    // (no worker: it climbs here)
  }
  let answered = false
  let asked:
    | {
        turn: ClimbTurn
        resolve: (answer: ClimbAnswer) => void
        reject: (error: Error) => void
      }
    | undefined
  const stop = () => {
    worker?.terminate()
    worker = undefined
  }
  if (worker) {
    worker.onmessage = ({ data }: MessageEvent<ClimbReply>) => {
      const own = asked
      asked = undefined
      if (data.type === 'answer') {
        answered = true
        own?.resolve(data.answer)
      } else {
        stop()
        own?.reject(new Error(data.message))
      }
    }
    worker.onerror = (e) => {
      e.preventDefault?.()
      const own = asked
      asked = undefined
      stop()
      if (!own) return
      // (one that never loaded has told nothing yet: the climb starts here instead)
      if (answered) own.reject(new Error('The search stopped working.'))
      else own.resolve(playHere(own.turn))
    }
    worker.postMessage({ type: 'start', job, line } satisfies ClimbCommand)
  }
  return {
    turn: (turn) =>
      worker
        ? new Promise((resolve, reject) => {
            asked = { turn, resolve, reject }
            worker?.postMessage({ type: 'turn', turn } satisfies ClimbCommand)
          })
        : Promise.resolve().then(() => playHere(turn)),
    release: () => {
      stop()
      asked?.resolve({ plays: [], values: [] })
      asked = undefined
    },
  }
}
