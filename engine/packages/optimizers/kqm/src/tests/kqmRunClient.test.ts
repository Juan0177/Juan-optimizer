import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compareTeamKqm, optimizeTeamKqm } from '../kqm'
import { kqmSets } from '../kqmArtifacts'
import { kqmBuildWorkers } from '../kqmBuildPool'
import { kqmQuickRun } from '../kqmQuickRun'
import type { KqmWorkerReply, KqmWorkerRequest } from '../kqmRunClient'
import { createKqmRunHost } from '../kqmRunHost'
import { triedKqmRun } from '../kqmTriedRun'
import type { KqmResult, KqmStep } from '../kqmTypes'
import { setup } from './kqmTestTeam'

type Client = typeof import('../kqmRunClient.js')
let client: Client

/** A run's worker that does its work here, on copies as a real one gets them */
class LocalWorker {
  static made: LocalWorker[] = []
  static start: 'ready' | 'unavailable' | 'broken' | 'missing' = 'ready'
  onmessage?: (event: { data: KqmWorkerReply }) => void
  onerror?: (event: { message: string; preventDefault(): void }) => void
  posted: KqmWorkerRequest[] = []
  terminated = false
  private readonly handle = createKqmRunHost((reply) => this.reply(reply))
  constructor(url: URL) {
    // (the run builds and searches in this thread)
    if (LocalWorker.start === 'missing' || !String(url).includes('kqmRun'))
      throw new Error('No worker')
    LocalWorker.made.push(this)
    if (LocalWorker.start === 'broken') queueMicrotask(() => this.fail())
    else if (LocalWorker.start === 'unavailable')
      this.reply({ type: 'unavailable', message: 'No nested workers' })
    else this.reply({ type: 'ready' })
  }
  reply(reply: KqmWorkerReply) {
    const data = structuredClone(reply)
    queueMicrotask(() => {
      if (!this.terminated) this.onmessage?.({ data })
    })
  }
  fail() {
    this.onerror?.({ message: 'Out of memory', preventDefault() {} })
  }
  postMessage(message: KqmWorkerRequest) {
    const copy = structuredClone(message)
    this.posted.push(copy)
    void this.handle(copy)
  }
  terminate() {
    this.terminated = true
  }
}

const weapons = ['AmenomaKageuchi', 'SacrificialSword', 'FavoniusLance']
function args() {
  const { database, teamId, teamOpt } = setup()
  teamOpt.kqm!.excludedWeapons = allWeaponKeys.filter(
    (key) => !weapons.includes(key)
  )
  teamOpt.kqm!.excludedSets = kqmSets().filter(
    (key) => !['BlizzardStrayer', 'NoblesseOblige'].includes(key)
  )
  return { database, teamId, teamOpt, gender: 'F' as const }
}
/** A run that works its Energy out from a rotation, and that rotation */
function triedArgs() {
  const run = args()
  const { database, teamId, teamOpt, gender } = run
  teamOpt.kqm!.energySource = 'calculator'
  const names = Object.keys(teamOpt.attacks).map((k) => ({
    characterKey: k as CharacterKey,
    name: k,
  }))
  const rotation = (text: string) => ({
    database,
    teamId,
    gender,
    names,
    teamOpt,
    text,
    opener: '',
    timing: { edits: {} },
    frameData: {},
  })
  return { run, rotation }
}
const pickOf = (result: KqmResult) => ({
  result,
  characterKey: 'KamisatoAyaka' as const,
  sets: result.builds.KamisatoAyaka!.sets,
  weapon: { key: 'SacrificialSword' as const, refinement: 5 },
})

beforeEach(async () => {
  LocalWorker.made = []
  LocalWorker.start = 'ready'
  vi.stubGlobal('Worker', LocalWorker)
  vi.resetModules()
  client = await import('../kqmRunClient.js')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a KQM run in a worker of its own', () => {
  it('finds what a run on the page finds, and picks on it where its work is', async () => {
    const run = args()
    const steps: KqmStep[] = []
    const early: KqmResult[] = []
    const result = (await client.runTeamKqm({
      ...run,
      onStep: (step) => void steps.push(step),
      onEarly: (found) => void early.push(found),
    }))!
    const onPage = (await optimizeTeamKqm(run))!
    expect(result).toEqual(onPage)
    expect(steps.length).toBeGreaterThan(0)
    expect(early.length).toBeGreaterThan(0)

    const previews: KqmResult[] = []
    steps.length = 0
    const picked = await client.pickTeamKqm({
      ...run,
      ...pickOf(result),
      onPreview: (preview) => void previews.push(preview),
      onStep: (step) => void steps.push(step),
    })
    expect(steps.some((step) => step.stage === 'rank')).toBe(true)
    expect(picked).toEqual(await compareTeamKqm({ ...run, ...pickOf(onPage) }))
    expect(previews[0].after).toEqual(picked!.after)
    expect(LocalWorker.made).toHaveLength(1)
    const [worker] = LocalWorker.made
    expect(worker.posted[1]).toMatchObject({ pick: { result: early.length } })

    // a pick on a pick, also once the worker has dropped that, and one on a result found elsewhere
    const again = await client.pickTeamKqm({ ...run, ...pickOf(picked!) })
    const last = worker.posted.at(-1) as { pick: { result: number } }
    expect(last.pick.result).toEqual(expect.any(Number))
    const dropped = last.pick.result
    worker.reply({ type: 'result', id: -1, number: 99, last: true, dropped })
    await Promise.resolve()
    expect(await client.pickTeamKqm({ ...run, ...pickOf(picked!) })).toEqual(
      again
    )
    expect(worker.posted.at(-1)).toMatchObject({ pick: { result: picked } })
    expect(LocalWorker.made).toHaveLength(1)
    expect(await client.pickTeamKqm({ ...run, ...pickOf(onPage) })).toEqual(
      picked
    )
    expect(LocalWorker.made).toHaveLength(2)
    expect(worker.terminated).toBe(true)
  })

  it('runs rotations tried one after another in one worker, each with its own Automatic ER and buffs', async () => {
    const { run, rotation } = triedArgs()
    const { database } = run
    const before = await client.runTeamKqm(args())
    const first = 'KamisatoAyaka E N3 CA'
    const texts = [first, `${first} Q`]
    const { made } = LocalWorker
    const runner = client.kqmRunner(database)
    const found = []
    for (const text of texts)
      found.push(await runner.run({ ...run, rotation: rotation(text) }))
    // (the page's idle run worker makes room, and theirs stays)
    expect(before).toBeDefined()
    expect(made).toHaveLength(2)
    expect(made[0].terminated).toBe(true)
    expect(made[1].posted).toHaveLength(2)
    for (const [i, own] of found.entries()) {
      const onPage = await triedKqmRun({ ...run, rotation: rotation(texts[i]) })
      expect(own!.result).toEqual(onPage!.result)
      expect(own!.measured).toEqual(onPage!.measured)
      // (the team's own switches, and those of the buffs the rotation times)
      expect(own!.switches).toEqual(onPage!.switches)
      expect(own!.switches!.passives!.KamisatoAyaka).toEqual({
        KamisatoAyaka: { afterBurst: 'on', afterSkillA1: 'afterSkill' },
      })
      expect(own!.teamOpt.kqm).toMatchObject(own!.switches!)
      expect(own!.teamOpt.kqm!.energyCalculator).toEqual(
        onPage!.measured!.calculator
      )
    }
    expect(found[1]!.measured).not.toEqual(found[0]!.measured)
    // (one that is stopped leaves the worker to the next)
    let stopped = false
    const cancelled = runner.run({
      ...run,
      rotation: rotation(first),
      isCancelled: () => stopped,
    })
    stopped = true
    expect(await cancelled).toBeUndefined()
    expect(await runner.run({ ...run, rotation: rotation(first) })).toEqual(
      found[0]
    )
    expect(made).toHaveLength(2)
    // a pick on what it found, written since, is worked out by a run's worker of its own
    runner.release()
    expect(made[1].terminated).toBe(true)
    const pick = {
      ...run,
      teamOpt: found[0]!.teamOpt,
      ...pickOf(found[0]!.result),
    }
    expect(await client.pickTeamKqm(pick)).toEqual(await compareTeamKqm(pick))
    expect(made).toHaveLength(3)
    expect(await runner.run({ ...run, rotation: rotation(first) })).toBe(
      undefined
    )
  })

  it('does a quick run for a rotation there too', async () => {
    const { run, rotation } = triedArgs()
    const runner = client.kqmRunner(run.database)
    const { result } = (await runner.run({
      ...run,
      rotation: rotation('KamisatoAyaka E N3 CA'),
    }))!
    const few = kqmQuickRun(result)!
    const other = { ...run, rotation: rotation('KamisatoAyaka E N3 CA Q') }
    const quick = (await runner.run({ ...other, ...few }))!
    expect(LocalWorker.made[0].posted.at(-1)).toMatchObject({ job: few })
    expect(quick.result).toEqual(
      (await triedKqmRun({ ...other, ...few }))!.result
    )
    expect(quick.result.rankings).toEqual({})
    runner.release()
  })

  it.each([
    false,
    true,
  ])('its builders stay for the next rotation where told so: %s', async (keepWorkers) => {
    const release = vi.spyOn(kqmBuildWorkers, 'release')
    const { run, rotation } = triedArgs()
    const runner = client.kqmRunner(run.database, keepWorkers)
    await runner.run({ ...run, rotation: rotation('KamisatoAyaka E N3 CA') })
    runner.release()
    expect(release).toHaveBeenCalledTimes(1)
    expect(release.mock.calls[0][0]! > 0).toBe(keepWorkers)
    release.mockRestore()
  })

  it('keeps the results of its run and of the latest picks', async () => {
    const run = args()
    const result = (await client.runTeamKqm(run))!
    const dropped = () =>
      replies.flatMap((reply) =>
        reply.type === 'result' && reply.dropped !== undefined
          ? [reply.dropped]
          : []
      )
    const [worker] = LocalWorker.made
    const replies: KqmWorkerReply[] = []
    const { reply } = worker
    worker.reply = (own) => {
      replies.push(own)
      reply.call(worker, own)
    }
    // (each pick is shown and then settled: two results)
    for (let i = 0; i < 14; i++)
      await client.pickTeamKqm({ ...run, ...pickOf(result) })
    const numbers = replies.flatMap((r) =>
      r.type === 'result' && r.result ? [r.number] : []
    )
    expect(numbers.length).toBeGreaterThan(24)
    expect(dropped()).toEqual(numbers.slice(0, numbers.length - 24))
    const { pick } = worker.posted.at(-1) as { pick: { result: number } }
    expect(dropped()).not.toContain(pick.result)
  })

  it('is ended when it is cancelled', async () => {
    let cancelled = false
    const run = client.runTeamKqm({
      ...args(),
      isCancelled: () => cancelled,
      onStep: () => {
        cancelled = true
        // (it is asked to stop now and then: here it would be done by then)
        LocalWorker.made[0].reply = () => {}
      },
    })
    await expect(run).rejects.toThrow('Team optimization cancelled')
    expect(LocalWorker.made[0].terminated).toBe(true)
  })

  it.each([
    'missing',
    'unavailable',
    'broken',
  ] as const)('is done on the page where the worker is %s', async (start) => {
    LocalWorker.start = start
    const run = args()
    const result = await client.runTeamKqm(run)
    expect(result?.after.total).toBeGreaterThan(0)
    expect(LocalWorker.made.every((worker) => worker.terminated)).toBe(true)
    expect(
      (await client.pickTeamKqm({ ...run, ...pickOf(result!) }))?.after.total
    ).toBeGreaterThan(0)
  })

  it('fails with its worker once that has started', async () => {
    const told: boolean[] = []
    const unfollow = client.followKqmRuns(() =>
      told.push(client.isKqmRunning())
    )
    const run = client.runTeamKqm({
      ...args(),
      onStep: () => LocalWorker.made[0].fail(),
    })
    await expect(run).rejects.toThrow('Out of memory')
    expect(told).toEqual([true, false])
    unfollow()
  })
})
