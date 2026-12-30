import type { SteadyWorker } from '@genshin-optimizer/common/util'
import {
  awakeTimeout,
  errorFrom,
  WORKER_START_MS,
  workerFailure,
} from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { PostedFailure } from './postedFailure'
import { failureFrom } from './postedFailure'
import {
  lendWorker,
  type TeamOptWorkerMessage,
  type TeamOptWorkerReply,
  takeWorker,
  withDatabase,
} from './runClient'
import { initStatus, teamOptSolver } from './runSolver'
import type { TeamOptRunJob } from './runTeam'
import { teamOptResultSession } from './runTeam'
import type {
  TeamOptMemberOptions,
  TeamOptPicks,
  TeamOptPickView,
  TeamOptResult,
  TeamOptSession,
} from './solveTypes'

type SessionJob = Pick<
  TeamOptRunJob,
  'teamId' | 'gender' | 'teamOpt' | 'rankingBonusStats' | 'maxWorkers'
>
type Picked = TeamOptPickView & { rankings: TeamOptMemberOptions }
type RankingsAsked = Parameters<TeamOptSession['rankings']>

export type TeamOptPickRequest =
  | {
      type: 'openSession'
      id: number
      result: TeamOptResult
      job: SessionJob & {
        dbIndex: ArtCharDatabase['dbIndex']
        entries: Record<string, string>
        useSavedAttacks?: boolean
        visible: boolean
      }
    }
  | {
      type: 'pick'
      id: number
      picks: TeamOptPicks
      characterKey: CharacterKey
    }
  | {
      type: 'rankPick'
      id: number
      team: RankingsAsked[0]
      characterKey: CharacterKey
      pick: RankingsAsked[2]
      scope: RankingsAsked[4]
    }
  | { type: 'cancelPick'; id: number }

export type TeamOptPickReply =
  /** `best` absent: the result's team can't be tried on (`teamOptResultSession`) */
  | { type: 'sessionOpen'; id: number; best?: number }
  | { type: 'pickFigures'; id: number; view: TeamOptPickView }
  | { type: 'picked'; id: number; picked?: Picked }
  | { type: 'pickRanked'; id: number; rankings?: TeamOptMemberOptions }
  | { type: 'pickError'; id: number; failure: PostedFailure }

interface Asked {
  resolve: (reply: TeamOptWorkerReply | undefined) => void
  reject: (reason: unknown) => void
  onFigures?: (view: TeamOptPickView) => void
  isCancelled?: () => boolean
}

/** Picks are cancelled by a function the worker can't call: looked at this often (ms) */
const CANCEL_LOOK_MS = 40
/** The worker is ended after this long without a pick (what it holds is large) */
const IDLE_MS = 120_000

class PickWorkerUnavailable extends Error {}

/** The worker that has a result's team open: one at a time, for the result last picked on */
class PickWorker {
  readonly asked = new Map<number, Asked>()
  opened?: Promise<number | undefined>
  closed = false
  private nextId = 0
  private look?: ReturnType<typeof setInterval>
  private idle?: ReturnType<typeof setTimeout>
  private readonly endLate = awakeTimeout(
    () => this.end(new PickWorkerUnavailable('The worker did not start')),
    WORKER_START_MS
  )

  constructor(
    readonly owner: object,
    readonly worker: SteadyWorker
  ) {
    worker.onmessage = ({ data }: MessageEvent<TeamOptWorkerReply>) =>
      this.answer(data)
    worker.onerror = (event) => {
      event.preventDefault()
      this.end(
        errorFrom(workerFailure(event, 'The worker of the picks failed'))
      )
    }
    worker.onmessageerror = () =>
      this.end(new Error('Could not read what a pick gives'))
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', this.onVisible)
  }

  private onVisible = () =>
    this.post({
      type: 'visibility',
      visible: document.visibilityState === 'visible',
    })

  private post(message: TeamOptWorkerMessage) {
    this.worker.postMessage(message)
  }

  ask(
    message: (id: number) => TeamOptPickRequest,
    more: Pick<Asked, 'onFigures' | 'isCancelled'> = {}
  ) {
    return new Promise<TeamOptWorkerReply | undefined>((resolve, reject) => {
      const id = this.nextId++
      this.asked.set(id, { resolve, reject, ...more })
      clearTimeout(this.idle)
      this.look ??= setInterval(this.dropCancelled, CANCEL_LOOK_MS)
      // (one that this replaces is stopped first)
      this.dropCancelled()
      try {
        if (this.asked.has(id)) this.post(message(id))
      } catch (error) {
        this.settle(id)?.reject(error)
      }
    })
  }

  private dropCancelled = () => {
    for (const [id, { isCancelled }] of this.asked) {
      if (!isCancelled?.()) continue
      this.post({ type: 'cancelPick', id })
      this.settle(id)?.resolve(undefined)
    }
  }

  private settle(id: number) {
    const asked = this.asked.get(id)
    this.asked.delete(id)
    if (!this.asked.size) {
      clearInterval(this.look)
      this.look = undefined
      clearTimeout(this.idle)
      this.idle = setTimeout(() => this.end(), IDLE_MS)
    }
    return asked
  }

  private answer(reply: TeamOptWorkerReply) {
    this.endLate()
    if (reply.type === 'unavailable')
      return this.end(new PickWorkerUnavailable(reply.message))
    if (!('id' in reply)) return
    if (reply.type === 'pickFigures') {
      const asked = this.asked.get(reply.id)
      if (!asked?.isCancelled?.()) asked?.onFigures?.(reply.view)
    } else if (reply.type === 'pickError')
      this.settle(reply.id)?.reject(failureFrom(reply.failure))
    else this.settle(reply.id)?.resolve(reply)
  }

  /** Its worker, for another use: undefined while it works something out */
  giveBack(): SteadyWorker | undefined {
    if (this.closed || this.asked.size) return undefined
    this.detach()
    return this.worker
  }

  end(reason?: unknown) {
    if (this.closed) return
    this.detach()
    this.worker.terminate()
    for (const { reject, resolve } of this.asked.values())
      if (reason) reject(reason)
      else resolve(undefined)
    this.asked.clear()
  }

  private detach() {
    this.closed = true
    clearInterval(this.look)
    clearTimeout(this.idle)
    this.endLate()
    this.worker.onmessage = null
    this.worker.onerror = null
    this.worker.onmessageerror = null
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', this.onVisible)
    if (current === this) current = undefined
  }
}
let current: PickWorker | undefined
// (a run takes the picks' warm worker over once it has nothing to do)
lendWorker(() => current?.giveBack())

/**
 * A result's team to try other equipment on (`teamOptResultSession`) in a worker, the run's own
 * where it is still warm: the page stays free while a pick is worked out. The worker is opened
 * again when it ended meanwhile; on the page where workers are missing.
 */
export async function openTeamOptSession(
  database: ArtCharDatabase,
  job: SessionJob,
  result: TeamOptResult
): Promise<TeamOptSession | undefined> {
  const owner = {}
  // (its rankings are not needed to try gear on it, and large)
  const { options: _, gearComparisons: __, ...team } = result
  const start = () => {
    const warm = current?.giveBack()
    current?.end()
    let worker: SteadyWorker
    try {
      worker = warm ?? takeWorker(true)
    } catch {
      throw new PickWorkerUnavailable('Workers are missing')
    }
    const picks = new PickWorker(owner, worker)
    current = picks
    picks.opened = picks
      .ask((id) => ({
        type: 'openSession',
        id,
        result: team,
        job: withDatabase(database, job),
      }))
      .then((reply) => (reply?.type === 'sessionOpen' ? reply.best : undefined))
    return picks
  }
  const open = async () => {
    const picks = current?.owner === owner ? current : start()
    return { picks, best: await picks.opened }
  }
  let onPage: Promise<TeamOptSession | undefined> | undefined
  const here = () =>
    (onPage ??= teamOptResultSession(
      database,
      job,
      result,
      teamOptSolver(initStatus(), job.maxWorkers, () => {})
    ))
  const inWorker = async <T>(
    use: (picks: PickWorker) => Promise<T>,
    otherwise: (session: TeamOptSession | undefined) => Promise<T>
  ) => {
    if (onPage) return otherwise(await onPage)
    try {
      return await use((await open()).picks)
    } catch (error) {
      if (!(error instanceof PickWorkerUnavailable)) throw error
      console.warn('Picks are worked out on the page:', error)
      return otherwise(await here())
    }
  }

  let best: number | undefined
  try {
    best = (await open()).best
  } catch (error) {
    if (!(error instanceof PickWorkerUnavailable)) throw error
    console.warn('Picks are worked out on the page:', error)
    return here()
  }
  if (best === undefined) return undefined
  return {
    best,
    pick: (picks, characterKey, options = {}) =>
      inWorker(
        async (worker) => {
          const reply = await worker.ask(
            (id) => ({ type: 'pick', id, picks, characterKey }),
            options
          )
          return reply?.type === 'picked' ? reply.picked : undefined
        },
        async (session) => session?.pick(picks, characterKey, options)
      ),
    rankings: (team, characterKey, pick, isCancelled, scope) =>
      inWorker(
        async (worker) => {
          const reply = await worker.ask(
            (id) => ({
              type: 'rankPick',
              id,
              team: { builds: team.builds, weaponIds: team.weaponIds },
              characterKey,
              pick,
              scope,
            }),
            { isCancelled }
          )
          return reply?.type === 'pickRanked' ? reply.rankings : undefined
        },
        async (session) =>
          session?.rankings(team, characterKey, pick, isCancelled, scope)
      ),
  }
}
