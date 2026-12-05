import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import { describe, expect, it } from 'vitest'
import type { TimelineTrack } from './timelineModel'
import {
  rotationConditions,
  timelineTracks,
  trackTextAt,
  trackValueAt,
} from './timelineModel'

const hit = (
  t: number,
  element: SimHit['element'],
  tag: SimHit['tag'],
  cryo: boolean
) =>
  ({
    t,
    characterKey: 'Ganyu',
    path: ['skill', 'dmg'],
    tag,
    element,
    states: [
      {
        owner: 'team',
        path: ['resonance', 'ShatteringIce'],
        value: cryo ? 'on' : '',
      },
    ],
  }) as unknown as SimHit
const track = (
  path: string[],
  segments: TimelineTrack['segments']
): TimelineTrack => ({
  key: `team|${path.join('.')}`,
  owner: 'team',
  path,
  kind: 'steps',
  group: 'team',
  segments,
  max: 12,
})

describe('a rotation’s conditions, by time and by damage', () => {
  const sim = {
    start: 0,
    frames: 1000,
    // (Cryo on for 0–400, Frozen 400–500, none after)
    auras: [
      { t: 0, auras: { cryo: 1 } },
      { t: 400, auras: { frozen: 1 } },
      { t: 500, auras: {} },
    ],
    hits: [
      hit(100, 'cryo', 'skill', true),
      { ...hit(450, 'cryo', 'burst', true), characterKey: 'Shenhe' },
      hit(700, 'physical', 'normal', false),
      // (a transformative reaction can't crit: left out)
      {
        ...hit(720, 'cryo', 'other', false),
        path: ['reaction', 'superconduct'],
      },
    ],
  } as unknown as SimulationResult
  const damage = (h: SimHit) =>
    ({ 100: 300, 450: 300, 700: 400, 720: 999 })[h.t]
  it('Cryo Resonance: the enemy Cryo-affected or Frozen, and the damage that can crit then', () => {
    const c = rotationConditions(
      sim,
      [],
      ['Ganyu', 'Shenhe', 'Xiangling', 'Bennett'],
      damage
    )
    expect(c.cryo?.time).toBeCloseTo(0.5, 6)
    expect(c.cryo?.damage).toBeCloseTo(0.6, 6)
    // (per member, of their hits that can crit: Ganyu 1 of 2, Shenhe 1 of 1; of that damage,
    // Ganyu 300 of 700 and Shenhe 300 of 300)
    const [ganyu, shenhe, ...rest] = c.cryo?.members ?? []
    expect(rest).toEqual([])
    expect(ganyu.characterKey).toBe('Ganyu')
    expect(ganyu.hits).toBe(0.5)
    expect(ganyu.damage).toBeCloseTo(3 / 7, 6)
    expect(shenhe).toEqual({ characterKey: 'Shenhe', hits: 1, damage: 1 })
    // (one Cryo member: no resonance, nothing shown)
    expect(
      rotationConditions(
        sim,
        [],
        ['Ganyu', 'Xiangling', 'Bennett', 'Xingqiu'],
        damage
      ).cryo
    ).toBeUndefined()
    // (without damage figures: time only)
    const timeOnly = rotationConditions(
      sim,
      [],
      ['Ganyu', 'Shenhe', 'Xiangling', 'Bennett']
    ).cryo
    expect(timeOnly?.time).toBe(0.5)
    expect(timeOnly?.damage).toBeUndefined()
    expect(timeOnly?.members?.map((m) => Object.keys(m))).toEqual([
      ['characterKey', 'hits'],
      ['characterKey', 'hits'],
    ])
  })
  it('Polestar Field: up, its stacks while up, and the stacks its damage got', () => {
    const tracks = [
      track(
        ['reaction', 'polestarStacks'],
        [
          { start: 0, end: 200, value: '4' },
          { start: 200, end: 600, value: '12' },
        ]
      ),
      track(
        ['reaction', 'oppInsidePole'],
        [{ start: 0, end: 600, value: 'on' }]
      ),
    ]
    const c = rotationConditions(
      sim,
      tracks,
      ['Ganyu', 'Xiangling', 'Bennett', 'Xingqiu'],
      damage
    )
    expect(c.polestar?.time).toBeCloseTo(0.6, 6)
    // (4 for 200 frames, 12 for 400: 28/3)
    expect(c.polestar?.stacks).toBeCloseTo(28 / 3, 6)
    // (the Cryo hits: 300 at 4 stacks, 300 at 12; the Physical one gets none, the reaction is out)
    expect(c.polestar?.damageStacks).toBeCloseTo(8, 6)
    expect(c.polestar?.bonus).toEqual([])
    // (per member, on the hits it boosts: Ganyu's Cryo hit up at 4 stacks, Shenhe's at 12)
    expect(
      rotationConditions(
        sim,
        tracks,
        ['Ganyu', 'Shenhe', 'Bennett', 'Xingqiu'],
        damage
      ).polestar?.members
    ).toEqual([
      { characterKey: 'Ganyu', hits: 1, stacks: 4, damageStacks: 4 },
      { characterKey: 'Shenhe', hits: 1, stacks: 12, damageStacks: 12 },
    ])
    expect(
      rotationConditions(sim, tracks, ['Anastasya', 'Ganyu', 'Bennett'])
        .polestar?.bonus
    ).toEqual([{ characterKey: 'Anastasya', stacks: 1 }])
    expect(rotationConditions(sim, [], ['Ganyu']).polestar).toBeUndefined()
  })
})

describe('a kit’s resource as a track', () => {
  const window = (
    start: number,
    end: number,
    value: number,
    text?: string
  ) => ({
    owner: 'Vesna' as const,
    name: 'Sword Essence',
    max: 3,
    about: 'what fills it',
    value,
    ...(text && { text }),
    start,
    end,
  })
  const sim = {
    start: 100,
    frames: 400,
    buffWindows: [],
    resources: [
      window(0, 120, 0),
      window(120, 200, 2),
      window(200, 260, 2 + 1 / 6, '2 +1/6'),
      window(260, 300, 2 + 1 / 6, '2 +1/6'),
      window(300, 900, 0),
    ],
  } as unknown as SimulationResult

  it('a steps track over the kept rotation, named by its kit, its value as its text reads', () => {
    const [essence] = timelineTracks(sim)
    expect(essence).toMatchObject({
      owner: 'Vesna',
      path: ['Vesna', 'Sword Essence'],
      kind: 'steps',
      group: 'kit',
      max: 3,
      resource: { name: 'Sword Essence', about: 'what fills it' },
    })
    expect(essence.segments).toEqual([
      { start: 100, end: 120, value: '0' },
      { start: 120, end: 200, value: '2' },
      { start: 200, end: 300, value: '2.17', text: '2 +1/6' },
      { start: 300, end: 500, value: '0' },
    ])
    expect(trackValueAt(essence, 250)).toBe('2.17')
    expect(trackTextAt(essence, 250)).toBe('2 +1/6')
    expect(trackTextAt(essence, 150)).toBe('2')
  })

  it('left out when it stays empty all rotation', () => {
    expect(
      timelineTracks({
        ...sim,
        resources: [window(0, 900, 0)],
      } as unknown as SimulationResult)
    ).toEqual([])
  })
})
