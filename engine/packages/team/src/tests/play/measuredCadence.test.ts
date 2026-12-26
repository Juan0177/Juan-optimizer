/**
 * Automatic ER's Burst cadence is worked out from the rotation alone: played every rotation first,
 * then at the cadence each play measures, never from one measured before (fed back, an optional
 * "Q?" written again as "Q" stayed every 2nd: the player's Columbina report)
 */
import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { BurstEvery } from '../../measuredCadence'
import {
  measuredEnergy,
  measuredEnergyAsync,
  measuresItself,
} from '../../measuredCadence'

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
