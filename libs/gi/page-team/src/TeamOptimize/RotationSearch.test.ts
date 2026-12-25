import { SandboxStorage } from '@genshin-optimizer/common/database'
import { kqmSets } from '@genshin-optimizer/engine/optimizers/kqm'
import { withScenarioBurstEvery } from '@genshin-optimizer/engine/optimizers/rotation'
import type { TeamOptWorkerReply } from '@genshin-optimizer/engine/optimizers/team'
import { disposeTeamOptWorkerPool } from '@genshin-optimizer/engine/optimizers/team'
import {
  parseFrameData,
  parseTiming,
  teamBurstEvery,
} from '@genshin-optimizer/engine/team'
import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { createInstance } from 'i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { kqmBuilds, teamBuilds, teamRotationRun } from './rotationSearchSource'
import { likelyMain, searchSettings } from './useRotationSearch'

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

describe('how a rotation plays with the builds a tab finds for it', () => {
  const text = 'Shenhe E Q -> Ayaka E Q N2 CA'
  const args = (teamOpt: TeamOpt) => ({
    ...makeTeam(),
    gender: 'F' as const,
    teamOpt,
    attackStates: () => undefined,
  })

  it('the KQM tab: the length and Energy needs of its run', async () => {
    const weapons = ['AmenomaKageuchi', 'FavoniusLance']
    const sets = ['BlizzardStrayer', 'NoblesseOblige']
    const teamOpt = searchSettings('kqm', initTeamOpt())
    const i18n = createInstance()
    await i18n.init({
      lng: 'en',
      resources: {
        en: { charNames_gen: { KamisatoAyaka: 'Ayaka', Shenhe: 'Shenhe' } },
      },
    })
    const find = (energySource: 'calculator' | 'manual') =>
      kqmBuilds({
        ...args({
          ...teamOpt,
          kqm: {
            ...teamOpt.kqm!,
            energySource,
            excludedWeapons: allWeaponKeys.filter((k) => !weapons.includes(k)),
            excludedSets: kqmSets().filter((k) => !sets.includes(k)),
          },
        }),
        i18n,
      })(text, () => false)
    const { time, er, next } = (await find('calculator'))!
    expect(time).toBeGreaterThan(5)
    // (above 100%: two Cryo members share few particles; its builds have what it needs)
    expect(er!.KamisatoAyaka).toBeGreaterThan(100)
    expect(er!.Shenhe).toBeGreaterThan(100)
    expect(next.funded.KamisatoAyaka).toBeGreaterThan(er!.KamisatoAyaka! - 1)
    expect(next.funded.Shenhe).toBeGreaterThan(er!.Shenhe! - 1)
    // (typed in, they say nothing about the rotation)
    expect((await find('manual'))!.er).toBeUndefined()
  })

  it('Team optimize: its length, and what the ER calculator asks of the weapons found', async () => {
    const find = (energySource: 'calculator' | 'manual') =>
      teamBuilds({
        ...args({
          ...initTeamOpt(),
          energySource,
          keep: ['KamisatoAyaka', 'Shenhe'],
        }),
        rankingBonusStats: () => undefined,
        maxWorkers: 1,
      })(text, () => false)
    const { time, er } = (await find('calculator'))!
    expect(time).toBeGreaterThan(5)
    expect(er!.KamisatoAyaka).toBeGreaterThan(100)
    expect(er!.Shenhe).toBeGreaterThan(100)
    expect((await find('manual'))!.er).toBeUndefined()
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
    expect(run?.result.after.total).toBeGreaterThan(0)
    expect(run?.teamOpt.rotationTime).toBeGreaterThan(0)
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
    // (no template has such a team)
    expect(likelyMain('', names.slice(3))).toBe('Zhongli')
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
