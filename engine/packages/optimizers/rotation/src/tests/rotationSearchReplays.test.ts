import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import type { KqmReplayInput } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  LoadoutDatum,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import type { RotationPlayOptions } from '../rotationSearchScore'

const plays = vi.hoisted(() => [] as Partial<KqmReplayInput>[])
vi.mock('@genshin-optimizer/engine/team', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@genshin-optimizer/engine/team')>()
  return {
    ...actual,
    writtenKqmReplay: (...args: Parameters<typeof actual.writtenKqmReplay>) => {
      const replay = actual.writtenKqmReplay(...args)
      return (
        replay &&
        ((input: Parameters<NonNullable<typeof replay>>[0]) => {
          plays.push(input)
          return replay(input)
        })
      )
    },
  }
})

// (tests share their workers' modules: the scorer and what it plays with are imported anew after
// the mock, or one loaded by an earlier file would play without it)
async function load() {
  vi.resetModules()
  return {
    ...(await import('@genshin-optimizer/common/database')),
    ...(await import('@genshin-optimizer/engine/energy')),
    ...(await import('@genshin-optimizer/engine/optimizers/kqm')),
    ...(await import('@genshin-optimizer/engine/team')),
    ...(await import('@genshin-optimizer/gi/db')),
    ...(await import('../rotationSearchPool.js')),
    ...(await import('../rotationSearchScore.js')),
  }
}
let m: Awaited<ReturnType<typeof load>>
beforeAll(async () => {
  m = await load()
}, 300_000)
afterAll(() => vi.resetModules())

const keys: CharacterKey[] = ['Bennett', 'Xiangling']
const names = keys.map((characterKey) => ({ characterKey, name: characterKey }))
const kqmSettings = (): TeamOpt => ({
  ...m.initTeamOpt(),
  kqm: {
    refinement5: 1,
    refinement4: 5,
    talents: 10,
    energySource: 'calculator',
    energyCalculator: m.defaultEnergyCalculator(keys),
  },
})

describe('the plays a rotation search scores a rotation with', () => {
  let database: ArtCharDatabase
  let teamOpt: TeamOpt
  let teamId = ''
  let result: KqmResult
  const score = (text: string, options: RotationPlayOptions = {}) =>
    m.rotationScorer(
      database,
      m.kqmRotationSearchSetup(database, teamId, 'F', names, teamOpt, result, {
        opener: '',
        timing: m.parseTiming(null),
        frameData: m.parseFrameData(null),
      })
    )(text, options)
  beforeAll(async () => {
    database = new m.ArtCharDatabase(1, new m.SandboxStorage({}))
    teamOpt = kqmSettings()
    for (const key of keys)
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
    teamId = database.teams.new({
      loadoutData: keys.map((k) => ({
        teamCharId: database.teamChars.new(k),
      })) as LoadoutDatum[],
    })
    result = (await m.optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt: {
        ...teamOpt,
        attacks: {
          Bennett: [{ path: ['burst', 'dmg'], hits: 1, hitMode: 'avgHit' }],
          Xiangling: [{ path: ['burst', 'dmg1'], hits: 1, hitMode: 'avgHit' }],
        },
      },
      maxRounds: 2,
    }))!
  }, 300_000)
  beforeEach(() => {
    plays.length = 0
  })

  it('plays it once when a member writing no Burst measures the cadence the tab plays (every rotation)', () => {
    // (Bennett's measured cadence is 0, none written; the tab's is every rotation: played alike)
    expect(score('Bennett E -> Xiangling Q E 9[N4 D]')?.dps).toBeGreaterThan(0)
    expect(plays).toHaveLength(1)
  })

  it('plays it again at a measured cadence that plays otherwise (an optional Burst every 2nd)', () => {
    expect(score('Bennett E Q? -> Xiangling Q E 9[N4 D]')?.dps).toBeGreaterThan(
      0
    )
    expect(plays).toHaveLength(2)
    expect(plays[1].burstEvery).toMatchObject({ Bennett: 2 })
  })

  it('plays a search’s try with an optional Burst once, at the cadence that comes of it', () => {
    const text = 'Bennett E Q? -> Xiangling Q E 9[N4 D]'
    const measured = score(text)
    plays.length = 0
    expect(score(text, { likely: true })).toEqual(measured)
    expect(plays).toHaveLength(1)
    expect(plays[0].burstEvery).toEqual({ Bennett: 2 })
  })

  it('…and as any other where another comes of it (too short for its cooldown)', () => {
    const text = 'Bennett E Q? -> Xiangling E N1'
    const measured = score(text)
    const count = plays.length
    plays.length = 0
    expect(score(text, { likely: true })).toEqual(measured)
    expect(plays).toHaveLength(1 + count)
  })

  it('leaves out the kits’ meters, which only timelines show', () => {
    score('Bennett E Q -> Xiangling Q E 9[N4 D]')
    expect(plays.length).toBeGreaterThan(0)
    expect(plays.every((p) => p.recordMeters === false)).toBe(true)
  })
})

describe('a replay’s meters', () => {
  it('are sampled for a caller reading the play unless it says otherwise', () => {
    const database = new m.ArtCharDatabase(1, new m.SandboxStorage({}))
    database.chars.set('AratakiItto', {
      key: 'AratakiItto',
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    const teamId = database.teams.new({
      loadoutData: [
        { teamCharId: database.teamChars.new('AratakiItto') },
      ] as LoadoutDatum[],
    })
    const replay = m.writtenKqmReplay({
      database,
      teamId,
      members: m.teamOptMembers(database, teamId),
      gender: 'F',
      names: [{ characterKey: 'AratakiItto', name: 'Itto' }],
      teamOpt: m.initTeamOpt(),
      text: 'Itto E Q N4 N4 CA CA',
      opener: '',
      timing: { edits: {} },
      frameData: {},
    })!
    const meters = (recordMeters?: boolean) => {
      let names: string[] = []
      replay({
        constellations: {},
        gear: {},
        overrides: {},
        onPlay: (sim: { resources?: { name: string }[] }) => {
          names = (sim.resources ?? []).map((r) => r.name)
        },
        ...(recordMeters !== undefined && { recordMeters }),
      })
      return names
    }
    expect(meters()).toContain('Superlative Superstrength')
    expect(meters(false)).not.toContain('Superlative Superstrength')
  })
})
