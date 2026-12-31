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

/** Bennett and Xiangling's attacks per rotation as `text` plays */
function bennettXiangling() {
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
  return (text: string, teamOpt: TeamOpt, rotations?: number) =>
    writtenTeamReplay({
      database,
      teamId,
      members,
      gender: 'F',
      names,
      teamOpt,
      text,
      opener: '',
      timing: { edits: {}, rotations },
      frameData: {},
    })!({ gear: {}, overrides: {} })
}
type Played = ReturnType<ReturnType<typeof bennettXiangling>>
const hitsOf = (played: Played, talent: string) =>
  (played.attacks.Bennett ?? [])
    .filter((a) => a.path[0] === talent)
    .reduce((n, a) => n + (a.hits ?? 1), 0)

/** Every member's hits by attack and reaction, per written rotation */
const hitsPerRotation = (played: Played, rotations: number) => {
  const hits: Record<string, number> = {}
  for (const [key, attacks] of Object.entries(played.attacks))
    for (const { path, reaction, hits: n } of attacks) {
      const id = [key, ...path, reaction ?? ''].join(' ')
      hits[id] = (hits[id] ?? 0) + (n ?? 1) / rotations
    }
  return Object.fromEntries(
    Object.entries(hits)
      .map(([id, n]) => [id, +n.toFixed(4)] as const)
      .sort(([a], [b]) => a.localeCompare(b))
  )
}

describe('an optional Burst under the ER calculator', () => {
  it('plays as often as its Energy is counted', () => {
    const play = bennettXiangling()
    // (longer than Xiangling's Burst cooldown: the "Q?" is never skipped as played)
    const text =
      'Bennett E Q -> Xiangling E Q? -> Bennett N1 -> Xiangling N2 W8'
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      energySource: 'calculator',
      energyCalculator: defaultEnergyCalculator(keys),
    }
    const first = play(text, teamOpt)
    // (what the calculator fills in for a "Q?" the rotation plays every time: every 2nd)
    teamOpt.energyCalculator = calculatorWith(teamOpt.energyCalculator!, {
      burstEvery: 2,
    })
    const again = play(text, teamOpt)
    expect(hitsOf(first, 'burst')).toBeGreaterThan(0)
    expect(hitsOf(again, 'burst')).toBeCloseTo(hitsOf(first, 'burst') / 2, 6)
  })
})

describe('an action written for every Nth rotation', () => {
  it('counts that often with Energy Recharge set by hand', () => {
    const play = bennettXiangling()
    const teamOpt: TeamOpt = { ...initTeamOpt(), energySource: 'manual' }
    const played = (skill: string, burst: string) => {
      const p = play(
        `Bennett ${skill} ${burst} -> Xiangling E Q -> Bennett N1 -> Xiangling N2 W8`,
        teamOpt
      )
      return [hitsOf(p, 'skill'), hitsOf(p, 'burst')] as const
    }
    const [skill, burst] = played('E', 'Q')
    expect(skill).toBeGreaterThan(0)
    expect(burst).toBeGreaterThan(0)
    const rarer = played('E', 'Q[every=2]')
    expect(rarer[0]).toBeCloseTo(skill, 6)
    expect(rarer[1]).toBeCloseTo(burst / 2, 6)
    const both = played('E[every=2]', 'Q[every=3]')
    expect(both[0]).toBeCloseTo(skill / 2, 6)
    expect(both[1]).toBeCloseTo(burst / 3, 6)
  })

  it.each([
    ['E Q[every=2]', ['E Q', 'E']],
    ['E[every=2] Q', ['E Q', 'Q']],
    ['E Q[every=2]/N3', ['E Q', 'E N3']],
    ['[Q?[every=2] E : N3]', ['Q E', 'N3']],
    ['E Q[every=3]', ['E Q', 'E', 'E']],
  ])('plays "%s" as the rotations written out', (written, byHand) => {
    const play = bennettXiangling()
    const teamOpt: TeamOpt = { ...initTeamOpt(), energySource: 'manual' }
    const rotation = (bennett: string) =>
      `Bennett ${bennett} -> Xiangling E Q -> Bennett N1 -> Xiangling N2 W8`
    // (the same stretch of the fight: twice through each)
    const n = byHand.length
    const a = play(rotation(written), teamOpt, 2 * n)
    const b = play(byHand.map(rotation).join(' -> '), teamOpt, 2)
    expect(hitsPerRotation(a, 1)).toEqual(hitsPerRotation(b, n))
    expect(a.exactTime).toBeCloseTo(b.exactTime! / n, 1)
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
