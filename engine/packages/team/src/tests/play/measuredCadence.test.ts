/**
 * Automatic ER's Burst cadence is worked out from the rotation alone: played every rotation first,
 * then at the cadence each play measures, never from one measured before (fed back, an optional
 * "Q?" written again as "Q" stayed every 2nd: the player's Columbina report)
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import {
  defaultEnergyCalculator,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptKqm } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { writtenKqmReplay } from '../../kqmReplay'
import type { BurstEvery } from '../../measuredCadence'
import {
  measuredEnergy,
  measuredEnergyAsync,
  measuresItself,
} from '../../measuredCadence'
import { teamOptMembers } from '../../members'
import { kqmBurstEvery } from '../../writtenRotation'

const keys: CharacterKey[] = ['Columbina', 'Zibai']
/** A play that measures `measure(played)` for Columbina (Zibai bursts every rotation) */
const player = (measure: (played: number) => number) => {
  const plays: (BurstEvery | undefined)[] = []
  const play = (at: BurstEvery | undefined) => {
    plays.push(at)
    const played = Math.round(at?.Columbina ?? 1)
    const energy: RotationEnergy = {
      members: {
        Columbina: { burstEvery: measure(played >= 2 ? played : 1) },
        Zibai: { burstEvery: 1 },
      },
    }
    return { energy, played }
  }
  return { play, plays }
}

describe('a rotation’s measured Burst cadence', () => {
  it('a Burst written to play every rotation: one play, every rotation', () => {
    const { play, plays } = player(() => 1)
    const kept = measuredEnergy(keys, play)
    expect(plays).toEqual([undefined])
    expect(kept?.energy?.members.Columbina?.burstEvery).toBe(1)
  })

  it('an optional "Q?" counted every 2nd: played every 2nd, as it measures', () => {
    const { play, plays } = player(() => 2.2)
    const kept = measuredEnergy(keys, play)
    expect(plays).toEqual([undefined, { Columbina: 2.2, Zibai: 1 }])
    expect(kept?.played).toBe(2)
    expect(kept?.energy?.members.Columbina?.burstEvery).toBe(2.2)
  })

  it('never starts from a cadence measured before: "Q?" written as "Q" is every rotation again', () => {
    // (played every 2nd, any rotation's Burst is counted every 2nd: the old feedback loop)
    const { play, plays } = player((played) => played)
    const kept = measuredEnergy(keys, play)
    expect(plays[0]).toBeUndefined()
    expect(kept?.played).toBe(1)
  })

  it('plays measuring each other in a cycle: the one with the most Bursts, at its cadence', () => {
    const { play } = player((played) => (played === 1 ? 2 : 1))
    const kept = measuredEnergy(keys, play)
    expect(kept?.played).toBe(1)
    expect(kept?.energy?.members.Columbina?.burstEvery).toBe(1)
  })

  it('a Burst that a cadence would leave out (the fallback of "E?/Q"): as written, and as often as it plays', () => {
    // (ready in the rotations between the Skill's: played every 2nd from the first, never)
    const { play, plays } = player((played) => (played === 1 ? 2 : 0))
    const kept = measuredEnergy(keys, play)
    expect(plays).toEqual([undefined, { Columbina: 2, Zibai: 1 }])
    expect(kept?.played).toBe(1)
    expect(kept?.energy?.members.Columbina?.burstEvery).toBe(2)
  })

  it('and the other members at the cadence they measure', () => {
    const plays: (BurstEvery | undefined)[] = []
    const kept = measuredEnergy(keys, (at) => {
      plays.push(at)
      const energy: RotationEnergy = {
        members: {
          Columbina: {
            burstEvery: Math.round(at?.Columbina ?? 1) >= 2 ? 0 : 2,
          },
          Zibai: { burstEvery: 2 },
        },
      }
      return { energy, at }
    })
    expect(plays).toEqual([
      undefined,
      { Columbina: 2, Zibai: 2 },
      { Columbina: 1, Zibai: 2 },
    ])
    expect(kept?.at).toEqual({ Columbina: 1, Zibai: 2 })
    expect(kept?.energy?.members.Columbina?.burstEvery).toBe(2)
    expect(kept?.energy?.members.Zibai?.burstEvery).toBe(2)
  })

  it('members whose cadence is set (a Burst scenario) play it in every play', () => {
    const { play, plays } = player(() => 1)
    measuredEnergy(keys, play, { Zibai: 3 })
    expect(plays).toEqual([{ Zibai: 3 }])
  })

  it('works the same with plays in a worker', async () => {
    const { play, plays } = player(() => 2)
    const kept = await measuredEnergyAsync(keys, async (at) => play(at))
    expect(plays).toEqual([undefined, { Columbina: 2, Zibai: 1 }])
    expect(kept?.played).toBe(2)
  })

  it('is told of one play: what it measures is what it was played at, set cadences aside', () => {
    const { play } = player(() => 2.2)
    const { energy } = play({ Columbina: 2 })
    expect(measuresItself(keys, energy, { Columbina: 2 })).toBe(true)
    expect(measuresItself(keys, energy, undefined)).toBe(false)
    expect(measuresItself(keys, energy, { Columbina: 2, Zibai: 3 })).toBe(false)
    expect(
      measuresItself(keys, energy, { Columbina: 2, Zibai: 3 }, { Zibai: 3 })
    ).toBe(true)
    expect(measuresItself(keys, undefined, undefined)).toBe(false)
  })
})

describe('a Burst that is another action’s fallback ("E?/Q")', () => {
  const pair = ['Fischl', 'Bennett'] as const
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const loadoutData = pair.map((key) => {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    return { teamCharId: database.teamChars.new(key) } as LoadoutDatum
  })
  const teamId = database.teams.new({ loadoutData })
  const kqm: TeamOptKqm = { refinement5: 1, refinement4: 5 }
  const replayOf = (text: string) => {
    const replay = writtenKqmReplay({
      database,
      teamId,
      members: teamOptMembers(database, teamId),
      gender: 'F',
      names: pair.map((characterKey) => ({ characterKey, name: characterKey })),
      teamOpt: { ...initTeamOpt(), kqm },
      text,
      opener: '',
      timing: { edits: {} },
      frameData: {},
    })!
    return (at: BurstEvery | undefined) =>
      replay({
        constellations: {},
        gear: {},
        overrides: {},
        burstEvery: at ?? {},
      })
  }
  // (about 18 s: Fischl's Skill is ready every other rotation)
  const written = (bennett: string) =>
    `Fischl E?/Q N3 -> Bennett E ${bennett} N3 W12`
  const measured = (bennett: string, text = written(bennett)) => {
    const { energy } = measuredEnergy(pair, replayOf(text))!
    return pair.map((k) => energy!.members[k]!.burstEvery)
  }

  it('is counted as often as it plays', () => {
    expect(measured('Q')).toEqual([2, 1])
  })

  it('and one used when ready too: it comes every other time already', () => {
    const text = written('Q')
    expect(measured('Q', text.replace('E?/Q', 'E?/Q?'))).toEqual([2, 1])
  })

  it('and beside a Burst counted every 2nd', () => {
    expect(measured('Q?')).toEqual([2, 2])
  })

  it.each([
    written('Q'),
    written('Q?'),
    '{Fischl N1 E? | Fischl N2 Q} -> Bennett E Q? N3 W12',
    'Fischl E?/Q? N3 -> Bennett E Q N3 W12',
    'Fischl E?/Q? N3 -> Bennett E Q? N3 W12',
    '{Fischl N1 E? | Fischl N2 Q?} -> Bennett E Q N3 W12',
    'Fischl [E]?/[N1 Q?/N1] -> Bennett E Q N3 W12',
  ])('and plays the same from the saved calculator: %s', (text) => {
    const play = replayOf(text)
    const kept = measuredEnergy(pair, play)!
    const saved = kqmBurstEvery({
      ...kqm,
      energySource: 'calculator',
      energyCalculator: withRotationEnergy(
        defaultEnergyCalculator(pair),
        pair,
        kept.energy
      ),
    })
    expect(kept.attacks.Fischl?.some((a) => a.path[0] === 'burst')).toBe(true)
    expect(play(saved).attacks).toEqual(kept.attacks)
  })
})
