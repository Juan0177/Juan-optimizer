import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import type { HitElement, HitTag, KitModel } from '../../types'

/**
 * A Thousand Blazing Suns (kqmsim athousandblazingsuns.go and the game files): Scorching Brilliance
 * lasts 6 s from the wielder's Skill or Burst, once per 10 s, and its elemental Normal and Charged
 * hits add 2 s each, once per second and 6 s in all. Off the field it doesn't run down while the
 * wielder is in Nightsoul's Blessing.
 */
describe('A Thousand Blazing Suns', () => {
  type Step = { tag: HitTag; element?: HitElement; every: number }
  /** A kit whose E, Q and N last as long as asked, the N landing a hit every `every` frames */
  const kit = (
    characterKey: CharacterKey,
    { skill = 60, normal = 600 },
    hits?: Step,
    blessing = false
  ): KitModel => ({
    characterKey,
    element: 'pyro',
    source: 'test',
    ...(blessing && {
      nightsoul: () => ({ active: true, points: 50, max: 80 }),
    }),
    act(ctx, _state, action) {
      const frames = action.kind === 'normal' ? normal : skill
      if (action.kind === 'normal' && hits)
        for (let t = hits.every; t < frames; t += hits.every)
          ctx.hit(t, {
            path: [hits.tag, 'dmg'],
            tag: hits.tag,
            element: hits.element ?? 'pyro',
            label: `hit ${t}`,
          })
      return { frames }
    },
  })
  const play = (text: string, mavuika: KitModel, bennett = 600) => {
    const members: CharacterKey[] = ['Mavuika', 'Bennett']
    const sim = simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: {},
      elements: { Mavuika: 'pyro', Bennett: 'pyro' },
      repeats: 1,
      kits: { Mavuika: mavuika, Bennett: kit('Bennett', { skill: bennett }) },
      reactions: { onHit() {} },
      gear: { Mavuika: { weapon: 'AThousandBlazingSuns', refinement: 1 } },
    })
    const path = 'AThousandBlazingSuns.passive'
    const windows = sim.buffWindows.filter((w) => w.path.join('.') === path)
    // (declared: outside its windows it is off, whatever a rule or a saved switch says)
    expect(windows.length).toBeGreaterThan(0)
    return windows
      .filter((w) => w.value === 'on' && w.end > w.start)
      .map((w) => [w.start, w.end])
  }

  it('lasts 6 s from a Skill or a Burst, once per 10 s', () => {
    expect(play('Mavuika E N1', kit('Mavuika', {}))).toEqual([[0, 360]])
    expect(play('Mavuika Q N1', kit('Mavuika', {}))).toEqual([[0, 360]])
    // (a Burst 5 s after the Skill starts nothing, one 11 s after it does)
    expect(play('Mavuika E N1 Q N1', kit('Mavuika', { normal: 240 }))).toEqual([
      [0, 360],
    ])
    expect(play('Mavuika E N1 Q N1', kit('Mavuika', { normal: 600 }))).toEqual([
      [0, 360],
      [660, 1020],
    ])
  })

  it('is off for who never uses a Skill or a Burst', () => {
    expect(play('Mavuika N1 > Bennett E', kit('Mavuika', {}))).toEqual([])
  })

  it('elemental Normal and Charged hits add 2 s each, once per second, 6 s in all', () => {
    for (const tag of ['normal', 'charged'] as const) {
      const every = (frames: number, element?: HitElement) =>
        play(
          'Mavuika E N1',
          kit('Mavuika', { normal: 1200 }, { tag, element, every: frames })
        )
      expect(every(20)).toEqual([[0, 720]])
      // (hits at 5 s and 9 s: the second comes past the 8 s the first made of it)
      expect(every(240)).toEqual([[0, 480]])
      // (at 4.3 s, 7.7 s and 11 s: two in time)
      expect(every(200)).toEqual([[0, 600]])
      // (none before it ends)
      expect(every(400)).toEqual([[0, 360]])
      expect(every(20, 'physical')).toEqual([[0, 360]])
    }
    expect(
      play(
        'Mavuika E N1',
        kit('Mavuika', { normal: 1200 }, { tag: 'skill', every: 20 })
      )
    ).toEqual([[0, 360]])
  })

  it('a new one starts over: 6 s, and 6 s more at most', () => {
    const [first, second, ...rest] = play(
      'Mavuika E N1 E N1',
      kit('Mavuika', { normal: 590 }, { tag: 'normal', every: 20 })
    )
    // (the second Skill comes 10.8 s in, with the first still up)
    expect(first[0]).toBe(0)
    expect(second ? second[1] : first[1]).toBe(650 + 720)
    expect(rest).toEqual([])
  })

  it('runs down off the field, but not in Nightsoul’s Blessing', () => {
    const text = 'Mavuika E > Bennett E > Mavuika N1'
    expect(play(text, kit('Mavuika', {}))).toEqual([[0, 360]])
    // (60 frames of it went by before the swap out; the ticks give back 10 s, to 0.3 s)
    const [[start, end], ...rest] = play(
      text,
      kit('Mavuika', {}, undefined, true)
    )
    expect(rest).toEqual([])
    expect(start).toBe(0)
    expect(end).toBeGreaterThanOrEqual(660 + 300)
    expect(end).toBeLessThanOrEqual(660 + 300 + 36)
  })
})
