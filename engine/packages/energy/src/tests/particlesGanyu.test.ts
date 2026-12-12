/**
 * Ganyu's Ice Lotus drops 2 particles at its first hit and 2 at its explosion 6 s later (game
 * files: the Ball modifiers on SkillObj_Ganyu_IceBreaker_Dummy and _Dummy_EndBoom; kqmsim
 * ganyu/skill.go): each lot is caught by whoever is on the field as it arrives.
 */

import {
  energyCalcData,
  parseRotation,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { defaultEnergyCalculator } from '../calculatorSettings'
import { turretParticlesOf } from '../energyCalc'
import type { EnergyEventCollector } from '../rotationEnergy'
import { energyFromRotation, withRotationEnergy } from '../rotationEnergy'
import { openingEnergyFromRotation } from '../trackedEnergy'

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
    ...options,
  })

describe('Ganyu’s Ice Lotus particles', () => {
  const team: CharacterKey[] = ['Ganyu', 'Shenhe', 'Furina', 'Escoffier']
  const template =
    'Ganyu E -> Furina E D N1 Q -> Shenhe Q E -> Escoffier E Q -> Ganyu CA E Q CA -> Shenhe D N1 E N1 -> Ganyu 2[CA] -> Ganyu'

  it('2 at the first hit and 2 at the explosion, each caught by the member on the field as it arrives', () => {
    const sim = play(template, team)
    const lotus = sim.hits
      .filter(
        (h) =>
          h.label === 'Ice Lotus' &&
          h.t >= sim.start &&
          h.t < sim.start + sim.frames
      )
      .map((h) => h.t)
    expect(lotus).toHaveLength(2)
    const events: Parameters<EnergyEventCollector['add']>[0][] = []
    const energy = energyFromRotation(
      sim,
      team,
      1,
      {},
      {
        add: (event) => events.push(event),
        pendingOptional: [],
        repeat: false,
      }
    )
    const ganyu = energy.members.Ganyu!
    // (the sheet's Press: 4 a use)
    expect(energyCalcData.Ganyu!.skills[0].particles).toBe(4)
    expect(ganyu.turretParticles).toBe(8)
    expect(ganyu.turretCatchShares).toEqual({
      Furina: 25,
      Escoffier: 25,
      Ganyu: 50,
    })
    const lots = events.flatMap((e) =>
      e.kind === 'particle' && e.source === 'Ganyu'
        ? [[e.frame, e.amount, e.catcher]]
        : []
    )
    expect(lots).toEqual([
      [lotus[0] + 100, 2, 'Furina'],
      [lotus[0] + 360 + 100, 2, 'Escoffier'],
      [lotus[1] + 100, 2, 'Ganyu'],
      [lotus[1] + 360 + 100, 2, 'Ganyu'],
    ])
    const member = withRotationEnergy(
      defaultEnergyCalculator(team, sim.frames / 60),
      team,
      energy
    ).members.Ganyu!
    expect(turretParticlesOf('Ganyu', member, energyCalcData.Ganyu!)).toBe(8)
  })

  it('a 0-Energy opening counts only the lots that arrived before the Burst', () => {
    const made = (text: string) => {
      const sim = play(text, ['Ganyu', 'Bennett'], { repeats: 1, keep: 'all' })
      return openingEnergyFromRotation(sim, ['Ganyu', 'Bennett'], {}).find(
        (w) => w.characterKey === 'Ganyu'
      )!.members.Ganyu!.turretParticles
    }
    // (the Lotus at 13 and 373: its lots arrive at 113 and 473)
    expect(made('Ganyu E -> Bennett W5 -> Ganyu Q')).toBe(2)
    expect(made('Ganyu E -> Bennett W8 -> Ganyu Q')).toBe(4)
  })
})
