import type { SimHit } from '@genshin-optimizer/engine/sim'
import { describe, expect, it } from 'vitest'
import {
  hitNames,
  idleSpans,
  labelRoom,
  memberShades,
  secondTap,
  zoomStep,
} from './arrangementModel'

const hit = (label: string, t = 0): SimHit =>
  ({
    t,
    characterKey: 'Mitya',
    path: ['skill', 'x'],
    tag: 'skill',
    element: 'electro',
    label,
  }) as SimHit

describe('memberShades', () => {
  it('gives the second member of an element its own shade and keeps the first one’s', () => {
    const shades = memberShades(
      ['Sandrone', 'Mitya', 'Odette', 'Alyosha'],
      () => '#777777'
    )
    expect(shades.get('Sandrone')).toBe('#777777')
    expect(shades.get('Mitya')).toBe('#777777')
    expect(shades.get('Odette')).not.toBe(shades.get('Sandrone'))
    expect(shades.get('Alyosha')).not.toBe(shades.get('Mitya'))
  })
  it('picks the shade that looks least like the team’s other colours', () => {
    // (Odette, the second Cryo member, beside Vesna's Anemo mint: not the teal one)
    const theme: Record<string, string> = {
      Vesna: '#61dbbb',
      Vodyanitsa: '#5680ff',
      Anastasya: '#77a2e6',
    }
    const shades = memberShades(
      ['Vesna', 'Vodyanitsa', 'Anastasya', 'Odette'],
      (k) => theme[k] ?? '#77a2e6'
    )
    expect(shades.get('Odette')).not.toBe('#34b8b0')
  })
  it('gives a third member of the element a shade of its own', () => {
    const shades = memberShades(['Furina', 'Yelan', 'Xingqiu'], () => '#5680ff')
    expect(new Set(shades.values()).size).toBe(3)
  })
})

describe('idleSpans', () => {
  it('keeps the stretches between a member’s blocks that have its hits', () => {
    const spans = idleSpans(
      [
        { start: 10, end: 30 },
        { start: 60, end: 80 },
      ],
      [5, 20, 40, 45, 90],
      { start: 0, end: 100 }
    )
    expect(spans).toEqual([
      { start: 0, end: 10, hits: [5] },
      { start: 30, end: 60, hits: [40, 45] },
      { start: 80, end: 100, hits: [90] },
    ])
  })
  it('leaves out a stretch with no hit and merges overlapping blocks', () => {
    expect(
      idleSpans(
        [
          { start: 0, end: 50 },
          { start: 40, end: 70 },
        ],
        [60],
        { start: 0, end: 100 }
      )
    ).toEqual([])
  })
})

describe('hitNames', () => {
  it('names the hits that dealt the most first, without the Stellar-Conduct suffix', () => {
    const hits = [
      hit('Skill Pulse'),
      hit('Prism Surge (Stellar-Conduct)'),
      hit('Prism Surge (Stellar-Conduct)'),
    ]
    const damage = (h: SimHit) => (h.label === 'Skill Pulse' ? 10 : 100)
    expect(hitNames(hits, damage)).toEqual(['Prism Surge', 'Skill Pulse'])
    expect(hitNames(hits, undefined)).toEqual(['Prism Surge', 'Skill Pulse'])
  })
})

describe('labelRoom', () => {
  it('lets each label run to the next marker', () => {
    expect(labelRoom([0, 25, 25, 90], { start: 0, end: 100 })).toEqual([
      25, 65, 65, 10,
    ])
  })
})

describe('zoomStep', () => {
  it('steps through the zoom levels and stops at either end', () => {
    expect(zoomStep(1, 1)).toBe(1.5)
    expect(zoomStep(1.5, -1)).toBe(1)
    expect(zoomStep(1, -1)).toBe(1)
    expect(zoomStep(16, 1)).toBe(16)
    expect(zoomStep(4, 1)).toBe(5)
  })
})

describe('secondTap', () => {
  it('pairs a quick tap close to the last one, and nothing else', () => {
    const first = { time: 1000, x: 100, y: 50 }
    expect(secondTap(first, { time: 1200, x: 110, y: 58 })).toBe(true)
    expect(secondTap(first, { time: 1400, x: 100, y: 50 })).toBe(false)
    expect(secondTap(first, { time: 1100, x: 140, y: 50 })).toBe(false)
    expect(secondTap(undefined, first)).toBe(false)
  })
})
