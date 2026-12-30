import { SandboxStorage } from '@genshin-optimizer/common/database'
import { kqmRunner, kqmSets } from '@genshin-optimizer/engine/optimizers/kqm'
import type { OpenerPlay } from '@genshin-optimizer/engine/optimizers/rotation'
import { withScenarioBurstEvery } from '@genshin-optimizer/engine/optimizers/rotation'
import type { TeamOptWorkerReply } from '@genshin-optimizer/engine/optimizers/team'
import { disposeTeamOptWorkerPool } from '@genshin-optimizer/engine/optimizers/team'
import type { RotationTimingSettings } from '@genshin-optimizer/engine/sim'
import {
  parseFrameData,
  parseTiming,
  teamBurstEvery,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  initCharTC,
  initTeamOpt,
} from '@genshin-optimizer/gi/db'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { kqmResultDps } from './kqmDps'
import { likelyMain } from './likelyMain'
import type { FindBuilds, FoundBuilds } from './rotationSearchSource'
import {
  kqmBuilds,
  kqmSearchSource,
  teamBuilds,
  teamRotationRun,
  teamSearchSource,
} from './rotationSearchSource'
import { searchSettings } from './rotationSearchStart'

const makeTeam = () => {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const [key, weapon] of [
    ['KamisatoAyaka', 'AmenomaKageuchi'],
    ['Shenhe', 'Deathmatch'],
  ] as const) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: key,
      lock: false,
    })
  }
  const teamId = database.teams.new({
    loadoutData: [
      { teamCharId: database.teamChars.new('KamisatoAyaka') },
      { teamCharId: database.teamChars.new('Shenhe') },
    ] as LoadoutDatum[],
  })
  const names = [
    { characterKey: 'KamisatoAyaka' as const, name: 'Ayaka' },
    { characterKey: 'Shenhe' as const, name: 'Shenhe' },
  ]
  const saved = {
    opener: '',
    timing: parseTiming(null),
    frameData: parseFrameData(null),
  }
  return { database, teamId, names, saved }
}

describe('the builds a tab finds for a rotation', () => {
  const text = 'Shenhe E Q -> Ayaka E Q N2 CA'
  const isCancelled = () => false
  type Source = 'calculator' | 'manual'
  const tabs = {
    kqm: (energySource: Source, timing?: RotationTimingSettings) => {
      const { saved, ...team } = makeTeam()
      const teamOpt = searchSettings('kqm', initTeamOpt())
      const weapons = ['AmenomaKageuchi', 'FavoniusLance']
      const sets = ['BlizzardStrayer', 'NoblesseOblige']
      const runner = kqmRunner(team.database)
      onTestFinished(runner.release)
      return kqmBuilds({
        ...team,
        runner,
        gender: 'F',
        teamOpt: {
          ...teamOpt,
          kqm: {
            ...teamOpt.kqm!,
            energySource,
            excludedWeapons: allWeaponKeys.filter((k) => !weapons.includes(k)),
            excludedSets: kqmSets().filter((k) => !sets.includes(k)),
          },
        },
        saved: { ...saved, timing: timing ?? saved.timing },
        attackStates: () => undefined,
      })
    },
    team: (
      energySource: Source,
      timing?: RotationTimingSettings,
      { saved, ...team } = makeTeam()
    ) => {
      return teamBuilds({
        ...team,
        gender: 'F',
        teamOpt: {
          ...initTeamOpt(),
          energySource,
          keep: ['KamisatoAyaka', 'Shenhe'],
        },
        saved: { ...saved, timing: timing ?? saved.timing },
        attackStates: () => undefined,
        rankingBonusStats: () => undefined,
        maxWorkers: { alone: 1, beside: 1 },
      })
    },
  }
  const found = async (run: ReturnType<FindBuilds>): Promise<FoundBuilds> => {
    const builds = await run
    if (!builds || 'short' in builds) throw new Error('no builds')
    return builds
  }

  it('the KQM tab’s: what the rotation needs, and the figures its result shows', async () => {
    const { er, next, run } = await found(
      tabs.kqm('calculator')({ text }, { isCancelled })
    )
    // (above 100%: two Cryo members share few particles; its builds have what it needs)
    for (const k of ['KamisatoAyaka', 'Shenhe'] as const) {
      expect(er![k]).toBeGreaterThan(100)
      expect(next.funded[k]).toBeGreaterThan(er![k]! - 1)
    }
    if (run.tab !== 'kqm') throw new Error('another tab’s run')
    expect(next.shown.dps).toBe(kqmResultDps(run.result))
    expect(next.shown.dps).toBeGreaterThan(0)
    expect(next.shown.time).toBe(run.result.played!.rotationTime)
    expect(next.shown.time).toBeGreaterThan(5)
    // (the settings to use with it: its own Automatic ER)
    expect(run.measured).toBeDefined()
    expect(run.teamOpt.kqm!.energyCalculator).toEqual(run.measured!.calculator)
    expect(next.manualEr).toBe(false)
  })

  it('the KQM tab’s are not short by less than a roll of Energy Recharge', async () => {
    const { next, run } = await found(
      tabs.kqm('calculator')({ text }, { isCancelled })
    )
    if (run.tab !== 'kqm') throw new Error('another tab’s run')
    const { saved, ...team } = makeTeam()
    const shortWith = (reached: number, energySource: Source = 'calculator') =>
      kqmSearchSource({
        ...team,
        gender: 'F',
        saved,
        teamOpt: {
          ...run.teamOpt,
          kqm: { ...run.teamOpt.kqm!, energySource },
        },
        result: {
          ...run.result,
          energyRecharge: {
            ...run.result.energyRecharge,
            Shenhe: { target: 247.7, minimum: 247.7, value: reached },
          },
        },
      }).short
    expect(next.short).toBeUndefined()
    expect(shortWith(247.33)).toBeUndefined()
    expect(shortWith(242.3)).toBeUndefined()
    expect(shortWith(242)).toEqual({ Shenhe: { needs: 247.7, reached: 242 } })
    expect(shortWith(206.9)).toEqual({
      Shenhe: { needs: 247.7, reached: 206.9 },
    })
    expect(shortWith(206.9, 'manual')).toBeUndefined()
  })

  it('the KQM tab’s, quickly: about its own from those of another rotation, which its run goes on from', async () => {
    const builds = tabs.kqm('calculator')
    const other = { text: `${text} N1` }
    const { next: from } = await found(builds({ text }, { isCancelled }))
    const [whole, quick] = [
      await found(builds(other, { isCancelled, from })),
      await found(builds(other, { isCancelled, from, way: 'quick' })),
    ]
    const share = quick.next.dps / whole.next.dps
    expect(share).toBeGreaterThan(0.98)
    expect(share).toBeLessThan(1.01)
    expect(quick.run).toMatchObject({
      isUnfinished: true,
      result: { rankings: {} },
    })
    const rest = await found(
      builds(other, { isCancelled, from: quick.next, way: 'rest' })
    )
    expect(rest.next.dps).toBeGreaterThanOrEqual(quick.next.dps)
    for (const { run } of [whole, rest]) {
      expect(run).not.toHaveProperty('isUnfinished')
      if (run.tab !== 'kqm') throw new Error('another tab’s run')
      expect(Object.keys(run.result.rankings).length).toBeGreaterThan(0)
    }
  })

  it('Team optimize’s: what the ER calculator asks of the weapons found, and its team’s DPS', async () => {
    const builds = await tabs.team('calculator')({ text }, { isCancelled })
    if (!builds || !('nearest' in builds)) throw new Error('no builds')
    const { er, next, run } = builds.nearest!
    expect(er!.KamisatoAyaka).toBeGreaterThan(100)
    expect(er!.Shenhe).toBeGreaterThan(100)
    if (run.tab !== 'team') throw new Error('another tab’s run')
    const { rotationTime, attacks, energyCalculator } = run.teamOpt
    expect(rotationTime).toBeGreaterThan(5)
    expect(next.shown.time).toBe(rotationTime)
    expect(next.shown.dps).toBe(run.result.after.total / rotationTime!)
    expect(next.warmStart).toEqual({
      builds: run.result.builds,
      weapons: run.result.weapons,
    })
    // (the settings to use with it: the rotation's attacks and Automatic ER)
    expect(Object.keys(attacks).length).toBeGreaterThan(0)
    expect(run.measured).toBeDefined()
    expect(energyCalculator).toBeDefined()
    expect(next.manualEr).toBe(false)
  })

  it('members on a build of their own have to reach what the rotation needs too', async () => {
    const find = tabs.team('calculator')
    const builds = await find({ text }, { isCancelled })
    if (!builds || !('short' in builds)) throw new Error('not told')
    const { short, nearest, failure } = builds
    const members = ['KamisatoAyaka', 'Shenhe'] as const
    expect(Object.keys(short).sort()).toEqual([...members])
    for (const k of members) {
      expect(Math.round(short[k]!.needs)).toBe(nearest!.er![k])
      expect(short[k]!.reached).toBe(nearest!.next.funded[k])
      expect(short[k]!.reached).toBeLessThan(short[k]!.needs)
    }
    if (failure.type !== 'requirements') throw new Error('another reason')
    expect(failure.shortfalls).toEqual({})
    expect(Object.keys(failure.kept!).sort()).toEqual([...members])

    // (builds from before Automatic ER are short too, whoever they were found for)
    const { run, next } = nearest!
    if (run.tab !== 'team') throw new Error('another tab’s run')
    const { saved, ...team } = makeTeam()
    const withOld = (energySource: Source) =>
      teamSearchSource({
        ...team,
        gender: 'F',
        saved,
        teamOpt: { ...run.teamOpt, energySource: 'manual', keep: [] },
        liveTeamOpt: { ...run.teamOpt, energySource, keep: [] },
        result: run.result,
      })
    expect(withOld('manual').short).toBeUndefined()
    const { reached } = short.Shenhe!
    expect(withOld('calculator').short!.Shenhe).toEqual({
      needs: next.short!.Shenhe!.needs,
      reached,
    })

    // (one with no Burst needs none)
    const free = await found(
      find({ text: 'Shenhe E -> Ayaka E N3' }, { isCancelled })
    )
    expect(free.next.shown.dps).toBeGreaterThan(0)
  })

  it('counts the Energy that the sets and weapons of those builds give', async () => {
    const needOf = async (own: ReturnType<typeof makeTeam>) => {
      const builds = await tabs.team(
        'calculator',
        undefined,
        own
      )({ text }, { isCancelled })
      const next =
        builds && ('nearest' in builds ? builds.nearest! : (builds as never))
      return (next as FoundBuilds).er!
    }
    const plain = await needOf(makeTeam())

    const exile = makeTeam()
    for (const slotKey of ['flower', 'plume', 'sands', 'goblet'] as const)
      exile.database.arts.new({
        setKey: 'TheExile',
        rarity: 4,
        level: 0,
        slotKey,
        mainStatKey:
          slotKey === 'plume' ? 'atk' : slotKey === 'flower' ? 'hp' : 'atk_',
        substats: [],
        location: 'KamisatoAyaka',
        lock: false,
      })
    const fed = await needOf(exile)
    expect(fed.Shenhe).toBeLessThan(plain.Shenhe! - 5)
    expect(fed.KamisatoAyaka).toBe(plain.KamisatoAyaka)

    const tc = makeTeam()
    const { database, teamId } = tc
    const build = initCharTC('KamisatoAyaka', 'FavoniusSword')
    build.weapon = { ...build.weapon, level: 90, ascension: 6, refinement: 5 }
    build.artifact.sets = { TheExile: 4 }
    build.artifact.substats.stats.critRate_ = 0.6
    database.teams.setLoadoutDatum(
      teamId,
      database.teams.get(teamId)!.loadoutData[0]!.teamCharId,
      { buildType: 'tc', buildTcId: database.buildTcs.new(build) }
    )
    const theirs = await needOf(tc)
    // (Favonius particles are everyone's)
    expect(theirs.Shenhe).toBeLessThan(fed.Shenhe! - 5)
    expect(theirs.KamisatoAyaka).toBeLessThan(plain.KamisatoAyaka! - 5)
  })

  it('Energy Recharge typed in says nothing about the rotation', async () => {
    for (const tab of ['kqm', 'team'] as const) {
      const { er, next, run } = await found(
        tabs[tab]('manual')({ text }, { isCancelled })
      )
      expect(er).toBeUndefined()
      expect(run.measured).toBeUndefined()
      expect(next.manualEr).toBe(true)
      expect(await next.prices(async () => undefined)).toEqual({})
    }
  })

  it.each([
    'kqm',
    'team',
  ] as const)('the first rotation is counted, or not, as the search says: not as the tab is set (%s)', async (tab) => {
    const before: RotationTimingSettings = { edits: {}, rotations: 1 }
    const counted: RotationTimingSettings = { ...before, countOpener: true }
    const shown = async (timing: RotationTimingSettings, opener: OpenerPlay) =>
      (
        await found(
          tabs[tab]('manual', timing)({ text, opener }, { isCancelled })
        )
      ).next.shown
    const opener = 'Shenhe E -> Ayaka E N3'
    const asSetup = await shown(before, { text: opener })
    const asFirst = await shown(counted, { text: opener, counted: true })
    expect(asFirst.dps).not.toBeCloseTo(asSetup.dps, 0)
    expect(await shown(counted, { text: opener })).toEqual(asSetup)
    expect(await shown(before, { text: opener, counted: true })).toEqual(
      asFirst
    )
  })

  it('cancelled, it finds none', async () => {
    for (const tab of ['kqm', 'team'] as const)
      expect(
        await tabs[tab]('manual')({ text }, { isCancelled: () => true })
      ).toBeUndefined()
  })
})

describe('Team optimize’s builds for a rotation a search found', () => {
  it('a Burst used when ready plays as often as Automatic ER counts it, or as set by hand', async () => {
    const { database, teamId, names, saved } = makeTeam()
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      energySource: 'calculator',
      keep: ['KamisatoAyaka', 'Shenhe'],
    }
    const play = async (text: string, settings = teamOpt) => {
      const run = await teamRotationRun({
        database,
        gender: 'F',
        teamId,
        names,
        teamOpt: settings,
        text,
        saved,
        attackStates: () => undefined,
        rankingBonusStats: () => undefined,
        maxWorkers: 1,
        isCancelled: () => false,
      })
      if (!run || !('teamOpt' in run)) throw new Error('no builds')
      return run.teamOpt
    }
    const every = await play('Shenhe E Q -> Ayaka E 3[N3 CA] Q')
    const ready = await play('Shenhe E Q? -> Ayaka E 3[N3 CA] Q?')
    expect(teamBurstEvery(every)).toBeUndefined()
    expect(teamBurstEvery(ready)?.Shenhe).toBe(2)
    // (a rotation that doesn't wait for the Burst is shorter)
    expect(ready.rotationTime).toBeLessThan(every.rotationTime! - 0.3)

    const byHand = await play('Shenhe E Q? -> Ayaka E 3[N3 CA] Q?', {
      ...teamOpt,
      energyCalculator: withScenarioBurstEvery(ready.energyCalculator!, {
        Shenhe: 3,
      }),
    })
    expect(teamBurstEvery(byHand)?.Shenhe).toBe(3)
    expect(byHand.rotationTime).toBeLessThan(ready.rotationTime!)
  })

  it('teamRotationRun falls back cleanly without Worker and respects immediate cancellation', async () => {
    const { database, teamId, names, saved } = makeTeam()
    // Cancelled before starting returns undefined immediately
    const skipped = await teamRotationRun({
      database,
      gender: 'F',
      teamId,
      names,
      teamOpt: initTeamOpt(),
      text: 'Shenhe E Q -> Ayaka E Q N2 CA',
      saved,
      attackStates: () => undefined,
      rankingBonusStats: () => undefined,
      maxWorkers: 1,
      isCancelled: () => true,
    })
    expect(skipped).toBeUndefined()

    // Non-cancelled fallback run (kept members so no GOSolver worker is needed in Node) completes
    // cleanly and clears onAbort on exit
    const aborts: ((() => void) | undefined)[] = []
    const run = await teamRotationRun({
      database,
      gender: 'F',
      teamId,
      names,
      teamOpt: {
        ...initTeamOpt(),
        energySource: 'manual',
        keep: ['KamisatoAyaka', 'Shenhe'],
      },
      text: 'Shenhe E Q -> Ayaka E Q N2 CA',
      saved,
      attackStates: () => undefined,
      rankingBonusStats: () => undefined,
      maxWorkers: 1,
      isCancelled: () => false,
      onAbort: (fn) => aborts.push(fn),
    })
    if (!run || !('teamOpt' in run)) throw new Error('no builds')
    expect(run.result.after.total).toBeGreaterThan(0)
    expect(run.teamOpt.rotationTime).toBeGreaterThan(0)
    expect(typeof aborts[0]).toBe('function')
    expect(aborts.at(-1)).toBeUndefined()
  })

  afterEach(() => {
    disposeTeamOptWorkerPool()
    vi.unstubAllGlobals()
  })

  it('teamRotationRun uses the warm worker pool with warmStart/ranking:false and terminates immediately on abort', async () => {
    class StubWorker {
      static current: StubWorker
      onmessage?: (event: { data: TeamOptWorkerReply }) => void
      postMessage = vi.fn()
      terminate = vi.fn()
      constructor(url: URL | string) {
        // (the replay worker can't start here: the rotation plays on the page)
        if (String(url).includes('kqmReplay'))
          throw new Error('no replay worker')
        StubWorker.current = this
      }
    }
    vi.stubGlobal('Worker', StubWorker)
    const { database, teamId, names, saved } = makeTeam()
    const warmStart = { builds: {}, weapons: {} }
    let abortFn: (() => void) | undefined
    const pending = teamRotationRun({
      database,
      gender: 'F',
      teamId,
      names,
      teamOpt: { ...initTeamOpt(), energySource: 'manual' },
      text: 'Shenhe E Q -> Ayaka E Q N2 CA',
      saved,
      attackStates: () => undefined,
      rankingBonusStats: () => undefined,
      maxWorkers: 4,
      warmStart,
      isCancelled: () => false,
      onAbort: (fn) => {
        abortFn = fn
      },
    })
    // (after letting the page paint: the replay before the run is a long step)
    await vi.waitFor(() => expect(StubWorker.current).toBeDefined())
    const worker = StubWorker.current
    expect(worker.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        ranking: false,
        warmStart,
        skipProvisional: true,
      })
    )
    expect(typeof abortFn).toBe('function')
    abortFn?.()
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(await pending).toBeUndefined()
  })
})

describe('what a search is set to before anything is picked', () => {
  const names = (['Bennett', 'HuTao', 'Xingqiu', 'Zhongli'] as const).map(
    (characterKey) => ({ characterKey, name: characterKey })
  )
  it('the main DPS: who is on the field in the rotation written, else in one for the team', () => {
    expect(likelyMain('HuTao E -> Bennett E Q 3[N5] -> Xingqiu E', names)).toBe(
      'Bennett'
    )
    expect(likelyMain('', names)).toBe('HuTao')
  })
  it('one whose turn is its Skill and a wait too', () => {
    const team = (['YumemizukiMizuki', 'Odette', 'Anastasya'] as const).map(
      (characterKey) => ({ characterKey, name: characterKey })
    )
    expect(
      likelyMain(
        'Anastasya E Q N1 -> Odette E E -> YumemizukiMizuki N1 E W7.5',
        team
      )
    ).toBe('YumemizukiMizuki')
  })
  it.each<[main: CharacterKey, team: CharacterKey[]]>([
    ['Danica', ['Danica', 'Alyosha', 'Valeriy', 'Diona']],
    ['Zhongli', ['Zhongli']],
    ['Gaming', ['Gaming', 'Xianyun', 'Furina', 'Bennett']],
    // (the first one is only a support in the templates)
    ['Klee', ['Bennett', 'Sucrose', 'Klee']],
    ['Noelle', ['Gorou', 'Noelle', 'Furina', 'Xilonen']],
    ['Alhaitham', ['Bennett', 'Zhongli', 'Alhaitham']],
  ])('%s in a team no template is for: %j', (main, team) => {
    const members = team.map((key) => ({ characterKey: key, name: key }))
    expect(likelyMain('', members)).toBe(main)
  })
  it('Automatic Energy Recharge where a KQM tab never chose', () => {
    const teamOpt = initTeamOpt()
    expect(searchSettings('kqm', teamOpt).kqm?.energySource).toBe('calculator')
    expect(searchSettings('team', teamOpt)).toBe(teamOpt)
    const typed = {
      ...teamOpt,
      kqm: {
        ...searchSettings('kqm', teamOpt).kqm!,
        energySource: 'manual' as const,
      },
    }
    expect(searchSettings('kqm', typed)).toBe(typed)
  })
})
