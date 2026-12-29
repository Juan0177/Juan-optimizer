import { SandboxStorage } from '@genshin-optimizer/common/database'
import { WORKER_START_MS } from '@genshin-optimizer/common/util'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TeamOptPickReply } from '../pickClient'
import { openTeamOptSession } from '../pickClient'
import { createPickHost } from '../pickWorker'
import { disposeTeamOptWorkerPool, type TeamOptWorkerReply } from '../runClient'
import { teamOptResultSession } from '../runTeam'
import type { TeamOptResult, TeamOptSession } from '../solveTypes'
import { TeamOptSetRulesUnmet } from '../solveTypes'

vi.mock('../runTeam', async (original) => ({
  ...(await original<object>()),
  teamOptResultSession: vi.fn(),
}))

class StubWorker {
  static all: StubWorker[] = []
  onmessage?: (event: { data: TeamOptWorkerReply }) => void
  onerror?: (event: { message: string; preventDefault: () => void }) => void
  postMessage = vi.fn()
  terminate = vi.fn()

  constructor() {
    StubWorker.all.push(this)
  }

  reply(data: TeamOptWorkerReply) {
    this.onmessage?.({ data })
  }
  asked<T extends string>(type: T) {
    return this.postMessage.mock.calls
      .map(([message]) => message)
      .filter((message) => message.type === type)
  }
}

const result = {
  builds: {},
  options: { Furina: {} },
  gearComparisons: {},
} as unknown as TeamOptResult
const job = {
  teamId: 'team_0',
  gender: 'F' as const,
  teamOpt: initTeamOpt(),
  maxWorkers: 1,
}
const open = () =>
  openTeamOptSession(new ArtCharDatabase(1, new SandboxStorage()), job, result)
const picks = { Furina: { weaponId: 'weapon_1' } }
const inPage = {
  best: 7,
  pick: vi.fn(async () => undefined),
  rankings: vi.fn(async () => undefined),
} as unknown as TeamOptSession

beforeEach(() => {
  StubWorker.all = []
  vi.stubGlobal('Worker', StubWorker)
  vi.mocked(teamOptResultSession).mockReset().mockResolvedValue(inPage)
})
afterEach(() => {
  // (one worker is kept for the next pick: ended here)
  for (const worker of StubWorker.all)
    worker.onerror?.({ message: 'over', preventDefault: () => {} })
  disposeTeamOptWorkerPool()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** A session whose worker has answered that it is open */
async function opened() {
  const opening = open()
  const [worker] = StubWorker.all
  const [{ id }] = worker.asked('openSession')
  worker.reply({ type: 'sessionOpen', id, best: 100 })
  return { worker, session: (await opening)! }
}

describe('picks on a result, worked out in a worker', () => {
  it('opens the result’s team there, without its rankings', async () => {
    const { worker, session } = await opened()
    expect(session.best).toBe(100)
    const [{ result: sent }] = worker.asked('openSession')
    expect(sent).toEqual({ builds: {} })
    expect(teamOptResultSession).not.toHaveBeenCalled()
  })

  it('opens it on the page where the worker never says a word', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const opening = open()
    vi.advanceTimersByTime(WORKER_START_MS)
    expect((await opening)?.best).toBe(7)
    expect(StubWorker.all[0].terminate).toHaveBeenCalled()
  })

  it('…but waits for one that has started and takes long to open it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const opening = open()
    const [worker] = StubWorker.all
    worker.reply({ type: 'ready' })
    vi.advanceTimersByTime(WORKER_START_MS * 2)
    const [{ id }] = worker.asked('openSession')
    worker.reply({ type: 'sessionOpen', id, best: 100 })
    expect((await opening)?.best).toBe(100)
  })

  it('gives a pick’s figures first, then the pick with its rankings', async () => {
    const { worker, session } = await opened()
    const onFigures = vi.fn()
    const pending = session.pick(picks, 'Furina', { onFigures })
    await vi.waitFor(() => expect(worker.asked('pick')).toHaveLength(1))
    const [{ id, picks: sent }] = worker.asked('pick')
    expect(sent).toEqual(picks)
    const view = { builds: {} } as never
    worker.reply({ type: 'pickFigures', id, view })
    expect(onFigures).toHaveBeenCalledWith(view)
    const picked = { builds: {}, rankings: {} } as never
    worker.reply({ type: 'picked', id, picked })
    expect(await pending).toBe(picked)
  })

  it('stops a pick that is no longer wanted, and asks nothing more of it', async () => {
    const { worker, session } = await opened()
    let cancelled = false
    const onFigures = vi.fn()
    const pending = session.pick(picks, 'Furina', {
      onFigures,
      isCancelled: () => cancelled,
    })
    await vi.waitFor(() => expect(worker.asked('pick')).toHaveLength(1))
    const [{ id }] = worker.asked('pick')
    cancelled = true
    expect(await pending).toBeUndefined()
    expect(worker.asked('cancelPick')).toEqual([{ type: 'cancelPick', id }])
    worker.reply({ type: 'pickFigures', id, view: {} as never })
    expect(onFigures).not.toHaveBeenCalled()
  })

  it('opens the team again where its worker has ended', async () => {
    const { worker, session } = await opened()
    worker.onerror?.({ message: 'out of memory', preventDefault: () => {} })
    const pending = session.pick(picks, 'Furina')
    await vi.waitFor(() => expect(StubWorker.all).toHaveLength(2))
    const again = StubWorker.all[1]
    const [{ id }] = again.asked('openSession')
    again.reply({ type: 'sessionOpen', id, best: 100 })
    await vi.waitFor(() => expect(again.asked('pick')).toHaveLength(1))
    const [{ id: pick }] = again.asked('pick')
    again.reply({
      type: 'pickError',
      id: pick,
      failure: { type: 'error', message: 'No build' },
    })
    await expect(pending).rejects.toThrow('No build')
  })

  it('tells a team no pick can be tried on from an error', async () => {
    const opening = open()
    const [worker] = StubWorker.all
    const [{ id }] = worker.asked('openSession')
    worker.reply({
      type: 'pickError',
      id,
      failure: { type: 'sets', characterKeys: ['Furina'], kept: {} },
    })
    await expect(opening).rejects.toBeInstanceOf(TeamOptSetRulesUnmet)
    await expect(opening).rejects.toMatchObject({ characterKeys: ['Furina'] })
  })

  it('works on the page where workers are missing', async () => {
    vi.stubGlobal('Worker', undefined)
    const session = await open()
    expect(session?.best).toBe(7)
    await session?.pick(picks, 'Furina')
    expect(inPage.pick).toHaveBeenCalled()
  })
})

describe('the worker’s side of the picks', () => {
  const request = {
    type: 'openSession' as const,
    id: 1,
    result,
    job: { ...job, dbIndex: 1 as const, entries: {}, visible: true },
  }
  it('answers each request, and nothing for one cancelled meanwhile', async () => {
    const answers: TeamOptPickReply[] = []
    const { promise, resolve } = Promise.withResolvers<undefined>()
    vi.mocked(teamOptResultSession).mockResolvedValue({
      ...inPage,
      pick: async (_picks, _key, options) => {
        await promise
        options?.onFigures?.({} as never)
        return undefined
      },
    })
    const host = createPickHost((reply) => answers.push(reply))
    await host.handle(request)
    expect(answers).toEqual([{ type: 'sessionOpen', id: 1, best: 7 }])
    const pick = {
      type: 'pick' as const,
      picks,
      characterKey: 'Furina' as const,
    }
    const first = host.handle({ ...pick, id: 2 })
    const second = host.handle({ ...pick, id: 3 })
    await host.handle({ type: 'cancelPick', id: 2 })
    resolve(undefined)
    await Promise.all([first, second])
    expect(answers.slice(1).map(({ type, id }) => [type, id])).toEqual([
      ['pickFigures', 3],
      ['picked', 3],
    ])
  })

  it('says why a pick failed', async () => {
    const answers: TeamOptPickReply[] = []
    vi.mocked(teamOptResultSession).mockRejectedValue(new Error('No team'))
    const host = createPickHost((reply) => answers.push(reply))
    await host.handle(request)
    vi.mocked(teamOptResultSession).mockRejectedValue(
      new TeamOptSetRulesUnmet(['Furina'])
    )
    await host.handle(request)
    expect(answers).toMatchObject([
      { type: 'pickError', id: 1, failure: { type: 'error' } },
      {
        type: 'pickError',
        id: 1,
        failure: { type: 'sets', characterKeys: ['Furina'] },
      },
    ])
    expect(answers[0]).toHaveProperty('failure.message', 'No team')
  })
})
