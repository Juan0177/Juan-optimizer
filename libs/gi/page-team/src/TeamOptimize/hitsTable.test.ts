import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import { describe, expect, it } from 'vitest'
import { hitRows, hitsCsv, hitsMarkdown, playRotations } from './hitsTable'

const hit = (t: number, more: Partial<SimHit> = {}): SimHit => ({
  t,
  characterKey: 'Xiangling',
  path: ['skill', 'dmg'],
  tag: 'skill',
  element: 'pyro',
  label: 'Guoba',
  ...more,
})

// (an opener, then three rotations of 600 frames: the last two counted)
const sim = {
  start: 0,
  frames: 1900,
  rotationStarts: [60, 660, 1260],
  hits: [
    hit(30, {
      characterKey: 'Bennett',
      label: 'Passion Overload',
      element: 'pyro',
    }),
    hit(120),
    hit(150, { path: ['_marker', 'turretParticles', '2'], label: 'Particles' }),
    hit(160, { damage: false, label: 'Trigger' }),
    hit(700, {
      reaction: 'vaporize',
      weight: 1.5,
      onField: 'Bennett',
      label: 'Guoba, "big" hit',
    }),
    hit(1300, {
      path: ['reaction', 'overloaded'],
      tag: 'other',
      label: 'Overloaded',
    }),
  ],
} as unknown as SimulationResult

const rows = () =>
  hitRows({
    sim,
    countedFrom: 1,
    name: (ck) => ck,
    damage: (h) => (h.label === 'Overloaded' ? 500 : 100 * (h.weight ?? 1)),
    buffsOf: (h) => (h.t === 700 ? ['Bennett: Inspiration Field'] : []),
    teammatesOf: (h) =>
      h.t === 700 ? ['ATK (Bennett) 1,203', 'Pyro RES (Bennett) -15%'] : [],
    // (one hit: 80 without a CRIT, 200 with one, 100 on average; the Overloaded cannot CRIT)
    rollsOf: (h) =>
      h.label === 'Overloaded'
        ? { normal: 500, crit: 500, average: 500 }
        : { normal: 80, crit: 200, average: 100 },
    statsOf: (h) =>
      h.t === 700
        ? {
            hp: 10000,
            atk: 2000,
            def: 700,
            em: 96,
            er: 100,
            critRate: 5,
            critDmg: 50,
            dmgBonus: 46.6,
            resMulti: 0.9,
            defMulti: 0.487,
            dmgTaken: 1,
          }
        : undefined,
  })

describe('the timeline’s hits as rows', () => {
  it('keeps the damaging hits in order, each with its rotation, counted or not', () => {
    const r = rows()
    expect(r.map((x) => [x.frame, x.rotation, x.counted])).toEqual([
      [30, 'Opener', false],
      [120, '1', false],
      [700, '2', true],
      [1300, '3', true],
    ])
    expect(r[2]).toMatchObject({
      time: 11.667,
      rotationTime: 0.667,
      member: 'Xiangling',
      talent: 'Elemental Skill',
      element: 'Pyro',
      reaction: 'Vaporize',
      onField: 'Bennett',
      weight: 1.5,
      damage: 150,
      // (the row's damage counts 1.5 hits: its rolls too)
      nonCrit: 120,
      crit: 300,
      cumulative: 350,
      buffs: ['Bennett: Inspiration Field'],
    })
    expect(r[3]).toMatchObject({
      talent: 'Reaction',
      reaction: 'Overloaded',
      nonCrit: 500,
      crit: 500,
    })
  })

  it('writes CSV a spreadsheet opens as written: a byte order mark, quoted cells, a header', () => {
    const csv = hitsCsv(rows())
    expect(csv.startsWith('﻿Time (s),Frame,Rotation,Counted,')).toBe(true)
    const lines = csv.trim().split('\r\n')
    expect(lines).toHaveLength(5)
    // (the expected damage, between a hit without and with a CRIT: named so in a spreadsheet)
    expect(lines[0]).toContain(
      ',Hits,Average damage,Non-CRIT damage,CRIT damage,Average damage so far,'
    )
    expect(lines[3]).toBe(
      '11.67,700,2,yes,0.67,Xiangling,"Guoba, ""big"" hit",Elemental Skill,Pyro,Vaporize,Bennett,1.5,150,120,300,350,10000,2000,700,96,100.0,5.0,50.0,46.6,0.900,0.487,1.000,Bennett: Inspiration Field,"ATK (Bennett) 1,203; Pyro RES (Bennett) -15%"'
    )
  })

  it('writes Markdown with the setup, each rotation’s damage, each member’s counted share and every hit', () => {
    const md = hitsMarkdown(
      {
        team: 'Vape | Test',
        source: 'Team optimize, with the members’ own builds',
        members: [
          { name: 'Xiangling', build: 'Lv. 90, C6, The Catch R5' },
          { name: 'Bennett' },
        ],
        rotation: 'Bennett E Q -> Xiangling Q E',
        enemy: 'Lv. 100, 10% RES to every element',
        alwaysOn: ['Pyro Resonance'],
        exported: '2026-12-14 10:00 UTC, stellaroptimizer.com',
      },
      rows(),
      playRotations(sim, 1)
    )
    expect(md).toContain('# Vape \\| Test: every hit of the rotation')
    expect(md).toContain('- **Xiangling**: Lv. 90, C6, The Catch R5')
    expect(md).toContain('- Buffs on throughout: Pyro Resonance')
    // (rotation 2: 660 to 1260 frames, 10 s; rotation 3 to the play's end at 1900, 10.67 s)
    expect(md).toContain('| Opener | no | 0.00 | 1.00 | 1 | 100 | 100 |')
    expect(md).toContain('| 2 | yes | 11.00 | 10.00 | 1 | 150 | 15 |')
    expect(md).toContain('| 3 | yes | 21.00 | 10.67 | 1 | 500 | 47 |')
    // (the counted rotations only: Xiangling's 150 and the Overloaded's 500 of 650)
    expect(md).toContain('| Xiangling | 2.5 | 650 | 100.0% |')
    expect(md).toContain('Total: 650 in 20.67 s, 31 team DPS.')
    expect(md).toContain('| Guoba, "big" hit |')
    expect(md.split('\n').filter((l) => l.startsWith('| ')).length).toBe(
      // each table's header and rule: rotations (4), members (1), hits (4)
      6 + 3 + 6
    )
  })
})
