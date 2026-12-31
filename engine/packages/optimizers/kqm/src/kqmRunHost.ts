import { SandboxStorage } from '@genshin-optimizer/common/database'
import { postedError } from '@genshin-optimizer/common/util'
import {
  TeamOptCancelled,
  TeamOptSettingsError,
} from '@genshin-optimizer/engine/optimizers/team'
import type { Snapshot } from '@genshin-optimizer/engine/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { compareTeamKqm, optimizeTeamKqm } from './kqm'
import { giveKqmBuildThreads, kqmBuildWorkers } from './kqmBuildPool'
import { backgroundKqmReplay } from './kqmReplayClient'
import type { KqmWorkerReply, KqmWorkerRequest } from './kqmRunClient'
import { triedKqmRun } from './kqmTriedRun'
import type { KqmResult, KqmStep } from './kqmTypes'

/** Steps are posted this far apart at least (ms): the page draws no faster */
const STEP_MS = 60
/** The latest picks' results kept for a pick on them (and every one of the run's) */
const PICKS_KEPT = 24

/** The worker's side of `kqmRunClient`: a run, and the picks on what was found here */
export function createKqmRunHost(post: (reply: KqmWorkerReply) => void) {
  const running = new Set<number>()
  /** What was found here, by its number: a pick is tried on one of them */
  const results = new Map<number, KqmResult>()
  const picked: number[] = []
  let count = 0
  /** The database of the rotations tried one after another: the same for all of them */
  let copy: { key: string; database: ArtCharDatabase } | undefined
  const databaseOf = ({ key, dbIndex, entries }: Snapshot, keep: boolean) => {
    if (copy?.key === key) return copy.database
    const database = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
    if (keep) copy = { key, database }
    return database
  }

  /** Posts a run's latest step, and the last one of a burst too */
  const stepPoster = (id: number) => {
    let latest: KqmStep | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const send = () => {
      timer = undefined
      if (!latest) return
      post({ type: 'step', id, step: latest })
      latest = undefined
      timer = setTimeout(send, STEP_MS)
    }
    return {
      onStep(step: KqmStep) {
        latest = step
        if (timer === undefined) send()
      },
      stop: () => clearTimeout(timer),
    }
  }

  return async function handle(request: KqmWorkerRequest) {
    if ('cancel' in request) return void running.delete(request.cancel)
    const { id, snapshot, pick, tried, buildThreads } = request
    const { rotation, ...job } = request.job
    running.add(id)
    const isCancelled = () => !running.has(id)
    const show = (result: KqmResult | undefined, last = false) => {
      if (isCancelled()) return
      const number = count++
      if (result) results.set(number, result)
      if (result && pick) picked.push(number)
      const dropped = picked.length > PICKS_KEPT ? picked.shift() : undefined
      if (dropped !== undefined) results.delete(dropped)
      post({ type: 'result', id, result, number, last, dropped })
    }
    const steps = stepPoster(id)
    let player: ReturnType<typeof backgroundKqmReplay> | undefined
    try {
      giveKqmBuildThreads(buildThreads)
      const database = databaseOf(snapshot, !!tried)
      if (tried && rotation) {
        const run = await triedKqmRun({
          ...job,
          ...tried,
          database,
          rotation: { ...rotation, database },
          isCancelled,
          onStep: steps.onStep,
        })
        if (!isCancelled()) post({ type: 'result', id, ...run, last: true })
        return
      }
      const members = teamOptMembers(database, job.teamId)
      player =
        rotation &&
        backgroundKqmReplay({ ...rotation, database, members }, !pick)
      const args = {
        ...job,
        database,
        builders: kqmBuildWorkers,
        replay: player?.replay,
        isCancelled,
      }
      if (pick) {
        const { result, ...gear } = pick
        show(
          await compareTeamKqm({
            ...args,
            ...gear,
            result: typeof result === 'number' ? results.get(result)! : result,
            onStep: steps.onStep,
            onPreview: (preview) => show(preview),
          }),
          true
        )
      } else
        show(
          await optimizeTeamKqm({
            ...args,
            onStep: steps.onStep,
            onEarly: (early) => show(early),
          }),
          true
        )
    } catch (error) {
      if (!isCancelled())
        post({
          type: 'error',
          id,
          ...postedError(error),
          isCancelled: error instanceof TeamOptCancelled,
          isSettings: error instanceof TeamOptSettingsError,
        })
    } finally {
      steps.stop()
      running.delete(id)
      player?.close()
    }
  }
}
