import { SandboxStorage } from '@genshin-optimizer/common/database'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type {
  LoadoutDatum,
  TeamOpt,
  TeamOptEnergyCalculator,
  TeamOptEnergyMember,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { teamOptMembers } from '../../members'
import { writtenTeamReplay } from '../../teamReplay'
import { kqmBurstEvery, teamBurstEvery } from '../../writtenRotation'

const keys = ['Bennett', 'Xiangling'] as const

const calculator = (bennett: Partial<TeamOptEnergyMember>) =>
  calculatorWith(defaultEnergyCalculator(keys), bennett)
function calculatorWith(
  calc: TeamOptEnergyCalculator,
  bennett: Partial<TeamOptEnergyMember>
): TeamOptEnergyCalculator {
  return {
    ...calc,
    members: {
      ...calc.members,
      Bennett: { ...calc.members.Bennett!, ...bennett },
    },
  }
}
const team = (energyCalculator: TeamOptEnergyCalculator) => ({
  ...initTeamOpt(),
  energySource: 'calculator' as const,
  energyCalculator,
})
const kqm = (energyCalculator: TeamOptEnergyCalculator): TeamOptKqm => ({
  refinement5: 1,
  refinement4: 5,
  energySource: 'calculator',
  energyCalculator,
})

describe('Burst cadences', () => {
  it('reads a saved cadence as Automatic ER measures it, never as one set by hand', () => {
    const handSet = calculator({ burstEvery: 12, edited: ['burstEvery'] })
    expect(teamBurstEvery(team(handSet))).toBeUndefined()
    expect(kqmBurstEvery(kqm(handSet))).toBeUndefined()
  })

  it('plays a cadence the calculator measured, as its Energy is counted (a "Q?" every 2nd)', () => {
    const measured = calculator({ burstEvery: 2 })
    expect(teamBurstEvery(team(measured))).toEqual({ Bennett: 2, Xiangling: 1 })
    expect(kqmBurstEvery(kqm(measured))).toEqual({ Bennett: 2, Xiangling: 1 })
  })

  it('leaves a measured cadence past the played loops to the cooldowns that made it', () => {
    const measured = calculator({ burstEvery: 12.2 })
    expect(teamBurstEvery(team(measured))).toBeUndefined()
    expect(kqmBurstEvery(kqm(measured))).toBeUndefined()
  })
})

describe('an optional Burst under the ER calculator', () => {
  it('plays as often as its Energy is counted', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const spec = [
      ['Bennett', 'AquilaFavonia'],
      ['Xiangling', 'TheCatch'],
    ] as const
    const loadoutData: LoadoutDatum[] = []
    for (const [key, weapon] of spec) {
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 10, skill: 10, burst: 10 },
        constellation: 0,
      })
      database.weapons.new({
        key: weapon,
        level: 90,
        ascension: 6,
        refinement: 5,
        location: key,
        lock: false,
      })
      loadoutData.push({
        teamCharId: database.teamChars.new(key),
      } as LoadoutDatum)
    }
    const teamId = database.teams.new({ loadoutData })
    const members = teamOptMembers(database, teamId)
    const names = keys.map((characterKey) => ({
      characterKey,
      name: characterKey,
    }))
    // (longer than Xiangling's Burst cooldown: the "Q?" is never skipped as played)
    const text =
      'Bennett E Q -> Xiangling E Q? -> Bennett N1 -> Xiangling N2 W8'
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      energySource: 'calculator',
      energyCalculator: defaultEnergyCalculator(keys),
    }
    const play = () =>
      writtenTeamReplay({
        database,
        teamId,
        members,
        gender: 'F',
        names,
        teamOpt,
        text,
        opener: '',
        timing: { edits: {} },
        frameData: {},
      })!({ gear: {}, overrides: {} })
    const burstHits = (played: ReturnType<typeof play>) =>
      (played.attacks.Bennett ?? [])
        .filter((a) => a.path[0] === 'burst')
        .reduce((n, a) => n + (a.hits ?? 1), 0)
    const first = play()
    // (what the calculator fills in for a "Q?" the rotation plays every time: every 2nd)
    teamOpt.energyCalculator = calculatorWith(teamOpt.energyCalculator!, {
      burstEvery: 2,
    })
    const again = play()
    expect(burstHits(first)).toBeGreaterThan(0)
    expect(burstHits(again)).toBeCloseTo(burstHits(first) / 2, 6)
  })
})

describe('a cadence in the written rotation’s copies', () => {
  it('prefers the trace copy cadence over counted-rotation burstEvery when not hand-edited', () => {
    const base = calculator({ burstEvery: 3 })
    const withTrace: TeamOptEnergyCalculator = {
      ...base,
      timeline: {
        opening: {
          members: [...keys],
          frames: 1200,
          repeat: false,
          active: [{ frame: 0, character: 'Bennett' }],
          events: [],
          cadence: { Bennett: 2, Xiangling: 1 },
        },
      },
    }
    expect(teamBurstEvery(team(withTrace))).toEqual({
      Bennett: 2,
      Xiangling: 1,
    })
    expect(kqmBurstEvery(kqm(withTrace))).toEqual({
      Bennett: 2,
      Xiangling: 1,
    })
    // Hand-edited cadence overrides the trace cadence
    const edited = calculatorWith(withTrace, {
      burstEvery: 3,
      edited: ['burstEvery'],
    })
    expect(teamBurstEvery(team(edited))).toEqual({
      Bennett: 3,
      Xiangling: 1,
    })
  })
})
