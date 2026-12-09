/**
 * Particles a member's own hits drop while a Skill's state lasts (game files' drops, kqmsim's
 * particle callbacks: a count, then a cooldown on the member's clock): counted as the rotation
 * plays them, so a state cut short makes fewer than the sheet's option, a long one more. A Skill
 * use typed by hand counts the sheet's option, caught as a Skill's.
 */

import { parseRotation, simulateRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { defaultEnergyCalculator } from '../calculatorSettings'
import { calculateEnergyRecharge, turretParticlesOf } from '../energyCalc'
import { energyFromRotation, withRotationEnergy } from '../rotationEnergy'

const play = (
  text: string,
  members: CharacterKey[],
  options: { repeats?: number; keep?: 'all' | 'last2' } = {}
) =>
  simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
    constellations: {},
    repeats: options.repeats ?? 1,
    keep: options.keep ?? 'all',
  })
const drops = (sim: ReturnType<typeof play>, owner: CharacterKey) =>
  sim.hits
    .filter(
      (h) =>
        h.characterKey === owner &&
        h.path[0] === '_marker' &&
        h.path[1] === 'turretParticles'
    )
    .map((h) => Number(h.path[2]))

describe('particles from hits as played', () => {
  it('drop once per cooldown while the state lasts', () => {
    // Yoimiya: 1 per 2 s of Niwabi Fire-Dance arrows (the sheet: 4 a use)
    expect(
      drops(
        play('Yoimiya E N5 -> Bennett N5 N5 N5', ['Yoimiya', 'Bennett']),
        'Yoimiya'
      )
    ).toEqual([1, 1])
    expect(
      drops(play('Yoimiya N5 N5', ['Yoimiya', 'Bennett']), 'Yoimiya')
    ).toEqual([])
    // Ayato: 1 and 1 more half the time per 1.9 s of Shunsuiken (the sheet: 4.5)
    expect(
      drops(
        play('KamisatoAyato E N5 N5 N5', ['KamisatoAyato', 'Bennett']),
        'KamisatoAyato'
      )
    ).toEqual([1.5, 1.5, 1.5])
    // Tartaglia: a Melee Stance left at once drops 1 (the sheet's least: 3)
    expect(
      drops(
        play('Tartaglia E N1 -> Bennett N5', ['Tartaglia', 'Bennett']),
        'Tartaglia'
      )
    ).toEqual([1])
    // Hu Tao: 2 and 1 more half the time, then 5 s on her clock (her hitlag stretches it)
    expect(
      drops(
        play('HuTao E N2 CA N2 CA N2 CA N2 CA N2 CA', ['HuTao', 'Bennett']),
        'HuTao'
      )
    ).toEqual([2.5])
  })

  it('the calculator counts them; a typed use counts the option, caught by the member', () => {
    const team: CharacterKey[] = ['Yoimiya', 'Bennett']
    const sim = play('Yoimiya E N5 -> Bennett E N5 N5 N5', team, {
      repeats: 4,
      keep: 'last2',
    })
    const energy = energyFromRotation(sim, team, 2)
    expect(energy.members.Yoimiya!.turretParticles).toBe(2)
    const settings = withRotationEnergy(
      { ...defaultEnergyCalculator(team, sim.frames / 60 / 2), rng: 'average' },
      team,
      energy
    )
    const member = settings.members.Yoimiya!
    // (a Press option, not a turret's: the drops count all the same)
    expect(
      turretParticlesOf('Yoimiya', member, { skills: [{ perSecond: 0 }] })
    ).toBe(2)
    const own = (s: typeof settings) =>
      calculateEnergyRecharge(team, s).members.Yoimiya!.sources.own
    // (the first arrives while she is on the field: 3 Energy; the second after she left it: 80%)
    expect(own(settings)).toBeCloseTo(3 + 0.8 * 3)
    const typed = {
      ...settings,
      members: {
        ...settings.members,
        Yoimiya: { ...member, skillUses: 1, edited: ['skillUses' as const] },
      },
    }
    expect(
      turretParticlesOf('Yoimiya', typed.members.Yoimiya, {
        skills: [{ perSecond: 0 }],
      })
    ).toBeUndefined()
    // (the sheet's Press: 4 particles, hers as a Skill's, not shared out by field time)
    expect(own(typed)).toBeCloseTo(4 * 3)
  })
})
