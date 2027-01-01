/**
 * Automatic ER's calculator is the rotation's: nothing changed by hand in the calculator is kept
 * (a member's skill uses, field time, catcher), only the fight's own settings, a Burst cadence
 * set by hand (its Burst chip's) and a Favonius count or catcher set by hand (its weapon's card)
 */
import type { TeamOptEnergyCalculator } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { automaticEnergyCalculator } from '../automaticEnergy'
import {
  defaultEnergyCalculator,
  resetEnergyCalcMember,
  updateEnergyCalcMember,
  withRotationInputs,
} from '../calculatorSettings'
import { calculateEnergyRecharge } from '../energyCalc'
import type { RotationEnergy } from '../rotationEnergy'

const keys = ['Bennett', 'Xiangling'] as const
const saved = (): TeamOptEnergyCalculator => {
  const base = defaultEnergyCalculator([...keys])
  return {
    ...base,
    method: 'average',
    clearTime: 120,
    enemyParticles: 0,
    rng: 'worst',
    electroInterval: 4,
    edited: ['electroInterval'],
    members: {
      ...base.members,
      Bennett: {
        ...base.members.Bennett!,
        burstEvery: 3,
        skillUses: 7,
        catchBy: 'Xiangling',
        edited: ['burstEvery', 'skillUses', 'catchBy'],
      },
    },
  }
}

describe('Automatic ER’s calculator', () => {
  it('keeps the fight’s settings and of the members’ set by hand only a Burst cadence', () => {
    const calc = automaticEnergyCalculator(
      [...keys],
      saved(),
      18,
      'Bennett',
      undefined,
      undefined
    )
    expect(calc).toMatchObject({
      method: 'average',
      clearTime: 120,
      enemyParticles: 0,
      rng: 'worst',
      electroInterval: 0,
      rotationTime: 18,
    })
    expect(calc.edited).toBeUndefined()
    const fresh = defaultEnergyCalculator([...keys], 18, 'Bennett')
    expect(calc.members.Bennett).toEqual({
      ...fresh.members.Bennett,
      burstEvery: 3,
      edited: ['burstEvery'],
    })
    expect(calc.members.Xiangling).toEqual(fresh.members.Xiangling)
  })

  it('fills every member input from the rotation but a Burst cadence set by hand (a player report: it reverted on any change)', () => {
    const energy: RotationEnergy = {
      members: {
        Bennett: { burstEvery: 1, skillUses: 2.5, catchBy: 'Bennett' },
      },
      electroInterval: 6,
    }
    const calc = automaticEnergyCalculator(
      [...keys],
      saved(),
      18,
      'Bennett',
      undefined,
      energy
    )
    expect(calc.members.Bennett).toMatchObject({
      burstEvery: 3,
      skillUses: 2.5,
      catchBy: 'Bennett',
    })
    expect(calc.members.Bennett?.edited).toEqual(['burstEvery'])
    expect(calc.electroInterval).toBe(6)
    // (synced again, as a lock or constellation change does: still the one set)
    const again = automaticEnergyCalculator(
      [...keys],
      calc,
      18,
      'Bennett',
      { Bennett: 6 },
      energy
    )
    expect(again.members.Bennett?.burstEvery).toBe(3)
  })

  it('keeps a Favonius count and catcher set on a weapon’s card through every sync, and Use rotation gives them back (an audit: the card’s × 0.8 was lost)', () => {
    const energy: RotationEnergy = {
      members: {
        Bennett: {
          favoniusProcs: 1,
          favoniusCatchBy: 'Bennett',
          favoniusCatchShares: { Bennett: 70, Xiangling: 30 },
        },
      },
    }
    const sync = (saved: TeamOptEnergyCalculator | undefined) =>
      automaticEnergyCalculator([...keys], saved, 18, 'Bennett', {}, energy)
    const played = sync(undefined)
    expect(played.members.Bennett).toMatchObject({
      favoniusProcs: 1,
      favoniusCatchBy: 'Bennett',
    })
    const card = updateEnergyCalcMember(played, [...keys], 'Bennett', {
      favoniusProcs: 0.8,
      favoniusCatchBy: 'Xiangling',
    })
    const synced = sync(card)
    // (the sync gives back what was saved: nothing writes over it)
    expect(synced).toEqual(card)
    expect(synced.members.Bennett).toMatchObject({
      favoniusProcs: 0.8,
      favoniusCatchBy: 'Xiangling',
      edited: ['favoniusProcs', 'favoniusCatchBy'],
    })
    expect(sync(synced)).toEqual(synced)
    // (what the calculator counts with the holder's Favonius: 0.8 triggers of 3 clear particles,
    // caught by Xiangling, 80% of it off the field for Bennett in a party of 2)
    const held = (settings: TeamOptEnergyCalculator) =>
      calculateEnergyRecharge(
        [...keys],
        { ...settings, method: 'average' },
        { Bennett: 'FavoniusSword' },
        { Bennett: 5 }
      ).members
    expect(held(synced).Xiangling?.sources.favonius).toBeCloseTo(4.8, 6)
    expect(held(synced).Bennett?.sources.favonius).toBeCloseTo(3.84, 6)
    expect(held(played).Bennett?.sources.favonius).toBeGreaterThan(
      held(played).Xiangling?.sources.favonius ?? 0
    )
    // (a catcher who left the team: the holder itself, as the calculator's sync does)
    const left = automaticEnergyCalculator(
      ['Bennett', 'Sucrose'],
      synced,
      18,
      'Bennett',
      {},
      energy
    )
    expect(left.members.Bennett?.favoniusCatchBy).toBe('Bennett')
    expect(left.members.Bennett?.favoniusProcs).toBe(0.8)
    // (Use rotation on the card, or the calculator's Use rotation inputs: the rotation's again)
    expect(
      sync(
        resetEnergyCalcMember(synced, 'Bennett', [
          'favoniusProcs',
          'favoniusCatchBy',
        ])
      )
    ).toEqual(played)
    expect(sync(withRotationInputs(synced, [...keys]))).toEqual(played)
  })
})

describe('inputs given back to the written rotation', () => {
  it('drops a member’s marks for the fields given back only', () => {
    const base = defaultEnergyCalculator([...keys])
    const edited = updateEnergyCalcMember(base, [...keys], 'Bennett', {
      burstEvery: 2,
      favoniusProcs: 0.5,
    })
    const reset = resetEnergyCalcMember(edited, 'Bennett', ['favoniusProcs'])
    expect(reset.members.Bennett?.edited).toEqual(['burstEvery'])
    expect(reset.members.Xiangling).toBe(edited.members.Xiangling)
    const none = resetEnergyCalcMember(reset, 'Bennett', ['burstEvery'])
    expect('edited' in none.members.Bennett!).toBe(false)
    // (nothing of those set by hand: the same settings)
    expect(resetEnergyCalcMember(none, 'Bennett', ['burstEvery'])).toBe(none)
  })

  it('gives every input back but a Burst cadence', () => {
    const base = defaultEnergyCalculator([...keys])
    const edited = updateEnergyCalcMember(
      { ...base, edited: ['electroInterval'] },
      [...keys],
      'Bennett',
      { burstEvery: 2, skillUses: 4, weaponEnergyTriggers: 3 }
    )
    const back = withRotationInputs(edited, [...keys])
    expect(back.edited).toBeUndefined()
    expect(back.members.Bennett).toMatchObject({
      burstEvery: 2,
      skillUses: 4,
      weaponEnergyTriggers: 0,
      edited: ['burstEvery'],
    })
  })
})
