/**
 * Qingping (7.4 beta) and the 7.4 beta gear around her: the two new polearms and Empyrean
 * Sojourn's new 4-piece effect, as the beta's game text gives them (no reference sim yet).
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { shieldMarker } from '../../kits/common'
import { parseRotation } from '../../parse'
import { icdTracker } from '../../reactionIcd'
import { rotationSamples } from '../../rotationSamples'
import { simulateRotation } from '../../simulate'
import type { SimulationResult } from '../../simulationTypes'
import type { KitModel, SimGear } from '../../types'
import { type Cons, hitsOf, play } from '../kit'

const captures = (sim: SimulationResult) =>
  hitsOf(sim, 'Qingping').filter((h) => h.label.startsWith('Capture'))
/** A Qingping state's windows that are on: [start, end, value] */
const stateWindows = (sim: SimulationResult, cond: string) =>
  sim.buffWindows
    .filter(
      (w) =>
        w.path.join('.') === `Qingping.${cond}` && w.end > w.start && !!w.value
    )
    .map((w) => [w.start, w.end, w.value] as const)
const run = (text: string, members: CharacterKey[], cons: Cons = 0) =>
  play(text, members, { cons })

describe('Qingping', () => {
  it('her hits on the field drop a White Stone once per 1.5 s; the 4th makes a Capture, the first one with the Black Stone', () => {
    const sim = run('Qingping E N3 N3 N3 N3 N3 N3 N3 N3 N3 E N3 N3 N3', [
      'Qingping',
    ])
    const [board1, board2] = hitsOf(sim, 'Qingping', 'skill.dmg').map(
      (h) => h.t
    )
    // the stones: her normal hits on a board, 90 frames apart at least
    const stones: number[] = []
    for (const h of hitsOf(sim, 'Qingping').filter((h) => h.tag === 'normal')) {
      const board = h.t >= board2 ? board2 : board1
      if (h.t >= board + 900) continue
      const last = stones.filter((t) => t >= board).at(-1)
      if (last === undefined || h.t >= last + 90) stones.push(h.t)
    }
    const onBoard1 = stones.filter((t) => t < board2)
    const caps = captures(sim)
    expect(caps.map((h) => h.t)).toEqual(
      [onBoard1[3], ...(onBoard1[7] !== undefined ? [onBoard1[7]] : [])].map(
        (t) => t + 20
      )
    )
    expect(caps[0].path).toEqual(['skill', 'captureBlackDmg'])
    // (the second board's stones start from none: no Capture in its first 3 normal strings)
    expect(caps.every((h) => h.t < board2 + 20)).toBe(true)
  })

  it('off-field members drop White Stones on their own 1 s cooldown', () => {
    // (Oz hits every 59 frames: a stone every other hit at most, 4 by its 6th hit; with the 1.5 s
    // cooldown of the active character's hits it would take its 7th)
    const sim = run('Fischl E -> Qingping E W600', ['Qingping', 'Fischl'])
    const oz = hitsOf(sim, 'Fischl', 'skill.ozDmg').map((h) => h.t)
    const caps = captures(sim)
    expect(caps.length).toBe(1)
    expect(caps[0].t).toBe(oz[5] + 20)
  })

  it('her Burst drops 4 White Stones (Lv. 10) on the board, its hit one more, and the next Capture is Wake-Up Call', () => {
    const sim = run('Qingping E Q', ['Qingping'])
    const caps = captures(sim)
    expect(caps.length).toBe(1)
    expect(caps[0].path).toEqual(['passive2', 'captureBlackDmg'])
    // (one White Stone per drop counted toward Subtle Foresight's averaged buff)
    const stones = Math.max(
      0,
      ...stateWindows(sim, 'a1Avg').map(([, , v]) => +v)
    )
    expect(stones).toBe(5)
    for (const cond of ['a1DmgStacks', 'a1CritRateStacks', 'a1EnerRechStacks'])
      expect(stateWindows(sim, cond)).toEqual([])
  })

  it('Subtle Foresight tracks White Stones deterministically for the averaged buff, capped at 12 (18 with Accord), until the board ends', () => {
    expect(rotationSamples(['Qingping'])).toBe(1)
    const sim = run('Qingping E N3 N3 N3 N3 N3 N3 N3 N3 N3 N3', ['Qingping'], 1)
    const skill = hitsOf(sim, 'Qingping', 'skill.dmg')[0]
    const all = stateWindows(sim, 'a1Avg')
    expect(all.length).toBeGreaterThan(0)
    expect(all.every(([, , v]) => +v >= 1 && +v <= 12)).toBe(true)
    expect(Math.max(...all.map(([, , v]) => +v))).toBe(12)
    // (C1: the board lasts 21 s, its stacks to the frame)
    expect(Math.max(...all.map(([, end]) => end))).toBe(skill.t + 21 * 60)
    // (with Accord: up to 18 stones = 6 stacks each)
    const accord = run(
      'Qingping E Q N3 N3 N3 N3 N3 N3 N3 N3 N3 N3',
      ['Qingping', 'Ganyu'],
      1
    )
    expect(
      Math.max(0, ...stateWindows(accord, 'a1Avg').map(([, , v]) => +v))
    ).toBe(18)
  })

  it('C2 stacks once per Capture, up to 3, and a new board starts over', () => {
    const sim = run(
      `Qingping E Q ${'N3 '.repeat(14)}E N3 N3 N3 N3 N3 N3`,
      ['Qingping'],
      2
    )
    const [, board2] = hitsOf(sim, 'Qingping', 'skill.dmg').map((h) => h.t)
    const values = stateWindows(sim, 'c2Stacks')
    expect(captures(sim).filter((h) => h.t < board2).length).toBeGreaterThan(3)
    expect(
      values.filter(([start]) => start < board2).map(([, , v]) => v)
    ).toEqual(['1', '2', '3'])
    expect(values.find(([start]) => start >= board2)?.[2]).toBe('1')
  })

  it('C1 drops a White Stone every 3 s; C2 stacks up to 3; C4 restores 5 Energy once per 6 s', () => {
    const sim = run('Qingping E W1200', ['Qingping'], 4)
    // (no hits at all: C1's stones alone, 6 of them in 21 s, one Capture)
    expect(captures(sim).length).toBe(1)
    expect(stateWindows(sim, 'c2Stacks').map(([, , v]) => v)).toEqual(['1'])
    const energy = hitsOf(sim, 'Qingping').filter(
      (h) => h.path[0] === '_marker' && h.path[1] === 'flatEnergy'
    )
    expect(energy.length).toBeGreaterThan(1)
    expect(energy.every((h) => h.path[2] === '5')).toBe(true)
    for (let i = 1; i < energy.length; i++)
      expect(energy[i].t - energy[i - 1].t).toBeGreaterThanOrEqual(360)
  })

  it('attack data: Normal Attacks on standard ICD; her Charged Attack, plunge, Skill, Captures and Burst apply 1U Cryo with no ICD', () => {
    const sim = run('Qingping E Q CA CA N3 N3 N3 N3', ['Qingping'])
    const applies = icdTracker()
    const own = hitsOf(sim, 'Qingping').filter(
      (h) => h.element === 'cryo' && !h.path[0].startsWith('_')
    )
    const rest = own.filter((h) => h.tag !== 'normal')
    expect(rest.map((h) => h.path[0])).toEqual(
      expect.arrayContaining(['skill', 'burst', 'charged', 'passive2'])
    )
    expect(rest.filter((h) => h.tag === 'charged').length).toBe(2)
    for (const h of own) {
      const ok = applies(h)
      if (h.tag !== 'normal') expect([h.label, ok]).toEqual([h.label, true])
    }
    expect(rest.every((h) => (h.durability ?? 25) === 25)).toBe(true)
    expect(
      own.filter((h) => h.tag === 'normal').every((h) => h.icd === 'normal')
    ).toBe(true)
  })
})

/** Every action takes 60 frames; its normal hits 10 frames in, its Skill hits 10 frames in, a shield at its Skill */
const kit = (characterKey: CharacterKey, shield = false): KitModel => ({
  characterKey,
  element: 'geo',
  source: 'test',
  act(ctx, _state, action) {
    if (action.kind === 'normal')
      ctx.hit(10, {
        path: ['normal', '0'],
        tag: 'normal',
        element: 'physical',
        label: 'N1',
      })
    if (action.kind === 'skill') {
      ctx.hit(10, {
        path: ['skill', 'dmg'],
        tag: 'skill',
        element: 'geo',
        label: 'Skill',
      })
      if (shield) shieldMarker(ctx, 0, 600, 'Shield')
    }
    return { frames: 60 }
  },
})
const gearRun = (
  text: string,
  gear: Partial<Record<CharacterKey, SimGear>>
) => {
  const members: CharacterKey[] = ['Zhongli', 'Bennett']
  const sim = simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    constellations: {},
    elements: { Zhongli: 'geo', Bennett: 'pyro' },
    repeats: 1,
    kits: { Zhongli: kit('Zhongli', true), Bennett: kit('Bennett') },
    reactions: { onHit() {} },
    gear,
  })
  const windows = (path: string) =>
    sim.buffWindows
      .filter((w) => w.path.join('.') === path && w.end > w.start && !!w.value)
      .map((w) => [w.start, w.end - w.start])
  return { sim, windows }
}

describe('7.4 beta gear', () => {
  it("Adeptal Melody: its wielder's Skill gives ATK for 20 s; any member's Normal hit, once per 2 s, 2 Energy and Elemental DMG for 4 s", () => {
    const { sim, windows } = gearRun('Zhongli E -> Bennett N1 N1 N1', {
      Zhongli: { weapon: 'AdeptalMelody', refinement: 1 },
    })
    expect(windows('AdeptalMelody.melody')).toEqual([[0, 1200]])
    const normals = sim.hits.filter((h) => h.tag === 'normal').map((h) => h.t)
    // (the 2nd hit is within 2 s of the 1st; the 3rd refreshes the 4 s)
    expect(windows('AdeptalMelody.cadence')).toEqual([
      [normals[0], normals[2] + 240 - normals[0]],
    ])
    expect(
      sim.hits.filter(
        (h) => h.path.join('.') === '_marker.weaponEnergy.AdeptalMelody'
      ).length
    ).toBe(2)
  })

  it('Geo Contract: 20 s after its wielder creates a shield, never without one', () => {
    const gear = { Zhongli: { weapon: 'GeoContract', refinement: 1 } }
    expect(
      gearRun('Zhongli E -> Bennett N1', gear).windows('GeoContract.contract')
    ).toEqual([[0, 1200]])
    expect(
      gearRun('Zhongli N1 -> Bennett N1', gear).windows('GeoContract.contract')
    ).toEqual([])
  })

  it("Empyrean Sojourn 4pc: 10 s after the wearer's Skill hit, off the field too", () => {
    const { windows } = gearRun('Bennett E -> Zhongli N1', {
      Bennett: { sets: { PreludeOfTheKingfisherCanopy: 4 } },
    })
    expect(windows('PreludeOfTheKingfisherCanopy.set4')).toEqual([[10, 600]])
  })
})
