/**
 * Qingping (7.4 beta) and the 7.4 beta gear around her: the two new polearms and Empyrean
 * Sojourn's new 4-piece effect, as the beta's game text gives them (no reference sim yet).
 */

import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { shieldMarker } from '../../kits/common'
import { parseRotation } from '../../parse'
import { icdTracker } from '../../reactionIcd'
import { rotationAttacks } from '../../rotationAttacks'
import { rotationSamples } from '../../rotationSamples'
import { skillSetsForesight } from '../../rotationTokens'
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
const A1_CONDS = ['a1DmgStacks', 'a1CritRateStacks', 'a1EnerRechStacks']
/** The White Stones' frames (each one adds a Subtle Foresight stack, 12 at most) */
const stones = (sim: SimulationResult) =>
  A1_CONDS.flatMap((c) => stateWindows(sim, c).map(([start]) => start)).sort(
    (a, b) => a - b
  )
/** Subtle Foresight's most stacks of each buff on the board, and the most White Stones averaged */
const foresight = (sim: SimulationResult) => {
  const most = (c: string) =>
    Math.max(0, ...stateWindows(sim, c).map(([, , v]) => +v))
  const [dmg, crit, er] = A1_CONDS.map(most)
  return { dmg, crit, er, avg: most('a1Avg') }
}

describe('Qingping', () => {
  it('her hits on the field drop a White Stone once per 1.5 s; the 4th makes a Capture, the first one with the Black Stone', () => {
    const sim = run('Qingping E N3 N3 N3 N3 N3 N3 N3 N3 N3 E N3 N3 N3', [
      'Qingping',
    ])
    const [board1, board2] = hitsOf(sim, 'Qingping', 'skill.dmg').map(
      (h) => h.t
    )
    // the stones: her normal hits (and Captures) on a board, 90 frames apart at least
    const dropped: number[] = []
    for (const h of hitsOf(sim, 'Qingping').filter(
      (h) => h.tag === 'normal' || h.label.startsWith('Capture')
    )) {
      const board = h.t >= board2 ? board2 : board1
      if (h.t >= board + 900) continue
      const last = dropped.filter((t) => t >= board).at(-1)
      if (last === undefined || h.t >= last + 90) dropped.push(h.t)
    }
    expect(stones(sim)).toEqual(dropped)
    const onBoard1 = dropped.filter((t) => t < board2)
    const caps = captures(sim)
    expect(caps.map((h) => h.t)).toEqual(
      [onBoard1[3], ...(onBoard1[7] !== undefined ? [onBoard1[7]] : [])].map(
        (t) => t + 12
      )
    )
    expect(caps[0].path).toEqual(['skill', 'captureBlackDmg'])
    // (the second board's stones start from none: no Capture in its first 3 normal strings)
    expect(caps.every((h) => h.t < board2 + 12)).toBe(true)
  })

  it('off-field members drop White Stones on their own 1 s cooldown', () => {
    // (Oz hits every 59 frames: a stone every other hit at most, 4 by its 6th hit; with the 1.5 s
    // cooldown of the active character's hits it would take its 7th)
    const sim = run('Fischl E -> Qingping E W600', ['Qingping', 'Fischl'])
    const oz = hitsOf(sim, 'Fischl', 'skill.ozDmg').map((h) => h.t)
    const caps = captures(sim)
    expect(caps.length).toBe(1)
    expect(caps[0].t).toBe(oz[5] + 12)
  })

  it('a Capture drops a White Stone as any other hit of hers, on the same cooldowns', () => {
    // (hers on the field: only Oz has hit since the board, so the active cooldown is ready)
    const field = run('Fischl E -> Qingping E W600', ['Qingping', 'Fischl'])
    const [cap] = captures(field)
    expect(stones(field)).toContain(cap.t)
    // (her own hit completed it 12 frames before: the cooldown still runs)
    const own = run('Qingping E N3 N3 N3 N3', ['Qingping'])
    expect(captures(own).length).toBeGreaterThan(0)
    for (const { t } of captures(own)) expect(stones(own)).not.toContain(t)
  })

  it('her Burst drops its White Stones one every 0.1 s, while a board stands', () => {
    const sim = run('Qingping E Q', ['Qingping'])
    const start = sim.actions.find((a) => a.text === 'Q')!.start
    // (the Skill's hit, and the board with it, comes before the Burst it is cancelled into)
    expect(start).toBe(29)
    expect(hitsOf(sim, 'Qingping', 'skill.dmg')[0].t).toBe(20)
    // (the 5th is the Capture's own; the Burst's hit comes within the active cooldown)
    expect(stones(sim)).toEqual([18, 24, 30, 36, 48].map((d) => start + d))
    expect(captures(sim)[0].t).toBe(start + 36 + 12)
    // (no board, or one that starts after them: none)
    expect(stones(run('Qingping Q', ['Qingping']))).toEqual([])
    const late = run('Qingping Q E N1', ['Qingping'])
    expect(captures(late)).toEqual([])
  })

  it('her Burst and her N2C take as long as in the hit logs of beta runs', () => {
    const sim = run('Qingping E Q N2C N2C -> Fischl N1', ['Qingping', 'Fischl'])
    const burst = sim.actions.find((a) => a.text === 'Q')!.start
    expect(hitsOf(sim, 'Qingping', 'burst.dmg')[0].t).toBe(burst + 74)
    const at = (path: string) => hitsOf(sim, 'Qingping', path).map((h) => h.t)
    const [n1, n2, ca] = ['normal.0', 'normal.1', 'charged.dmg'].map(at)
    expect(n1[0]).toBe(burst + 76 + 27)
    expect([n2[0] - n1[0], ca[0] - n2[0], n1[1] - ca[0]]).toEqual([19, 63, 61])
    const swapped = run('Qingping E Q -> Fischl N1', ['Qingping', 'Fischl'])
    const out = swapped.actions.find((a) => a.characterKey === 'Fischl')!.start
    expect(out).toBeGreaterThanOrEqual(burst + 76)
  })

  it('Wake-Up Call goes to the Capture that lands, one completed just before the Burst too; its C2 stack to the next ones', () => {
    // (C1's stones every 3 s complete a Capture 12 s into the board, 5 frames before the Burst)
    const sim = run('Qingping E W11.93 Q', ['Qingping'], 2)
    const board = hitsOf(sim, 'Qingping', 'skill.dmg')[0].t
    const start = sim.actions.find((a) => a.text === 'Q')!.start
    expect(start).toBe(board + 725)
    const caps = captures(sim)
    // (3 of the Burst's stones and the first Capture's own complete the second)
    expect(caps.map((h) => [h.t, h.path.join('.')])).toEqual([
      [board + 732, 'passive2.captureBlackDmg'],
      [start + 30 + 12, 'skill.captureDmg'],
    ])
    expect(
      stateWindows(sim, 'c2Stacks').map(([from, , value]) => [from, value])
    ).toEqual([
      [caps[0].t + 1, '1'],
      [caps[1].t + 1, '2'],
    ])
    expect(
      rotationAttacks(sim)
        .Qingping!.filter((a) => /^capture/.test(a.path[1]))
        .map(
          (a) =>
            a.states?.find((s) => s.path.join('.') === 'Qingping.c2Stacks')
              ?.value ?? ''
        )
    ).toEqual(['', '1'])
  })

  it('Subtle Foresight grants its buffs in turn, at most 4 of each (6 with Accord), until the board ends', () => {
    expect(rotationSamples(['Qingping'])).toBe(1)
    const sim = run('Qingping E N3 N3 N3 N3 N3 N3 N3 N3 N3 N3', ['Qingping'], 1)
    const skill = hitsOf(sim, 'Qingping', 'skill.dmg')[0]
    expect(foresight(sim)).toEqual({ dmg: 4, crit: 4, er: 4, avg: 0 })
    const all = A1_CONDS.flatMap((c) => stateWindows(sim, c))
    // (never more than one stack apart: each stone goes to the buff with the fewest)
    const first = A1_CONDS.map((c) => stateWindows(sim, c)[0][0])
    expect(first).toEqual([...first].sort((a, b) => a - b))
    // (C1: the board lasts 21 s, its stacks to the frame)
    expect(Math.max(...all.map(([, end]) => end))).toBe(skill.t + 21 * 60)
    const accord = run(
      'Qingping E Q N3 N3 N3 N3 N3 N3 N3 N3 N3 N3',
      ['Qingping', 'Ganyu'],
      1
    )
    expect(foresight(accord)).toEqual({ dmg: 6, crit: 6, er: 6, avg: 0 })
  })

  it('E[foresight=...] sets the order from that Skill on; [foresight=average] counts a third of each per stone', () => {
    const order = (text: string) => foresight(run(text, ['Qingping']))
    expect(order('Qingping E[foresight=er] Q')).toEqual({
      dmg: 2,
      crit: 1,
      er: 2,
      avg: 0,
    })
    expect(order('Qingping E[foresight=crit,er] Q')).toEqual({
      dmg: 1,
      crit: 2,
      er: 2,
      avg: 0,
    })
    // (a later Skill without one keeps it: its board's first stone is ER)
    const later = run('Qingping E[foresight=er] W16 E N1', ['Qingping'])
    const board2 = hitsOf(later, 'Qingping', 'skill.dmg')[1].t
    const onBoard2 = (c: string) =>
      stateWindows(later, c).filter(([start]) => start >= board2)
    expect(onBoard2('a1EnerRechStacks')[0][2]).toBe('1')
    expect(onBoard2('a1DmgStacks')).toEqual([])
    const avg = run('Qingping E[foresight=average] Q', ['Qingping'])
    expect(foresight(avg)).toEqual({ dmg: 0, crit: 0, er: 0, avg: 5 })
    // (the sim decides all four conditionals either way: a saved one never adds to the board's)
    for (const sim of [avg, run('Qingping E Q', ['Qingping'])])
      for (const c of [...A1_CONDS, 'a1Avg'])
        expect(
          sim.buffWindows.some((w) => w.path.join('.') === `Qingping.${c}`)
        ).toBe(true)
  })

  it('[foresight] is read on her Skill only, from dmg, crit and er (the rest in the default order) or average', () => {
    const qingping = [{ characterKey: 'Qingping' as const, name: 'Qingping' }]
    const read = (text: string) => parseRotation(text, qingping)
    const first = (text: string) => read(text).steps[0].actions[0]
    expect(first('Qingping E[foresight=crit]').foresight).toBe('crit,dmg,er')
    expect(first('Qingping E[ foresight = ER, crit ]').foresight).toBe(
      'er,crit,dmg'
    )
    expect(first('Qingping E[foresight=er crit dmg]').foresight).toBe(
      'er,crit,dmg'
    )
    expect(first('Qingping E[foresight=avg]').foresight).toBe('average')
    expect(first('Qingping E[foresight=average]?').foresight).toBe('average')
    expect(read('Qingping E[foresight=crit] Q').warnings).toEqual([])
    for (const text of [
      'Qingping E[foresight=atk]',
      'Qingping E[foresight=crit,crit]',
      'Qingping E[foresight=]',
    ]) {
      expect(first(text).foresight).toBeUndefined()
      expect(read(text).warnings.join()).toMatch(/dmg, crit and er/)
    }
    expect(read('Qingping Q[foresight=crit]').warnings.join()).toMatch(
      /not one of its settings/
    )
    const fischl = [{ characterKey: 'Fischl' as const, name: 'Fischl' }]
    const other = parseRotation('Fischl E[foresight=crit]', fischl)
    expect(other.steps[0].actions[0].foresight).toBeUndefined()
    expect(other.warnings.join()).toMatch(/only a Skill with an order of buffs/)
    expect(skillSetsForesight('Qingping')).toBe(true)
    expect(skillSetsForesight('Fischl')).toBe(false)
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
