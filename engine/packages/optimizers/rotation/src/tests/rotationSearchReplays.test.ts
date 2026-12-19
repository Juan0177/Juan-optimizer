import { SandboxStorage } from '@genshin-optimizer/common/database'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import { optimizeTeamKqm } from '@genshin-optimizer/engine/optimizers/kqm'
import type { KqmReplayInput } from '@genshin-optimizer/engine/team'
import {
  parseFrameData,
  parseTiming,
  teamOptMembers,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { kqmRotationSearchSetup } from '../rotationSearchPool'
import { rotationScorer } from '../rotationSearchScore'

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

const keys: CharacterKey[] = ['Bennett', 'Xiangling']
const names = keys.map((characterKey) => ({ characterKey, name: characterKey }))
const saved = {
  opener: '',
  timing: parseTiming(null),
  frameData: parseFrameData(null),
}
const teamOpt: TeamOpt = {
  ...initTeamOpt(),
  kqm: {
    refinement5: 1,
    refinement4: 5,
    talents: 10,
    energySource: 'calculator',
    energyCalculator: defaultEnergyCalculator(keys),
  },
}

describe('the plays a rotation search scores a rotation with', () => {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  let teamId = ''
  let result: KqmResult
  const score = (text: string) =>
    rotationScorer(
      database,
      kqmRotationSearchSetup(
        database,
        teamId,
        'F',
        names,
        teamOpt,
        result,
        saved
      )
    )(text)
  beforeAll(async () => {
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
    result = (await optimizeTeamKqm({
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

  it('leaves out the kits’ meters, which only timelines show', () => {
    score('Bennett E Q -> Xiangling Q E 9[N4 D]')
    expect(plays.length).toBeGreaterThan(0)
    expect(plays.every((p) => p.recordMeters === false)).toBe(true)
  })
})

describe('a replay’s meters', () => {
  it('are sampled for a caller reading the play unless it says otherwise', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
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
    const replay = writtenKqmReplay({
      database,
      teamId,
      members: teamOptMembers(database, teamId),
      gender: 'F',
      names: [{ characterKey: 'AratakiItto', name: 'Itto' }],
      teamOpt: initTeamOpt(),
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
        onPlay: (sim) => {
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
