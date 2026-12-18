/**
 * Valeriy, Mitya and Tsaritsa's Blessing of Honor on kqmsim's recounted frames (KQM-git/kqmsim
 * 47a6bc7: 080002d Valeriy, b6d8459 + fa5a7f3 Mitya, fbf58db Anastasya)
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'

function run(text: string, members: CharacterKey[]) {
  return simulateRotation({
    rotation: parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    ),
    members,
    elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
    constellations: {},
    repeats: 1,
    keep: 'all',
  })
}
/** Frames from each action's start to the next one's, and each hit's frame into its action */
function play(text: string, who: CharacterKey) {
  const sim = run(text, [who])
  const starts = sim.actions.map((a) => a.start)
  const gaps = starts.slice(1).map((t, i) => t - starts[i])
  const hitAt = (label: string, action: number) =>
    sim.hits.find((h) => h.label === label && h.t >= starts[action])!.t -
    starts[action]
  return { sim, gaps, hitAt }
}

describe('Valeriy (kqmsim 080002d)', () => {
  it('Skill 33 frames (32 into the Burst), its hit at 27; Burst 58 (56 into a Normal), its hit at 47', () => {
    const { gaps, hitAt } = play('Valeriy E Q N1', 'Valeriy')
    expect(gaps).toEqual([32, 56])
    expect(hitAt('Skill', 0)).toBe(27)
    expect(hitAt('Burst', 1)).toBe(47)
  })
  it('a Charged Attack without Momentum takes 50 frames; Direct-Fire Mortar strikes at 46 and takes 68 into a dash', () => {
    expect(play('Valeriy CA E', 'Valeriy').gaps).toEqual([50])
    const { gaps, hitAt } = play('Valeriy E CA D', 'Valeriy')
    expect(gaps).toEqual([33, 68])
    expect(hitAt('Special Charge', 1)).toBe(46)
  })
  it('Normal Attacks: N1 into N2 at 16, N2 into N3 at 20, N3 into the Skill at its hit, 33 (plus each hit’s hitlag)', () => {
    const { gaps } = play('Valeriy N1 E', 'Valeriy')
    expect(gaps).toEqual([13 + 6])
    expect(play('Valeriy N3 E', 'Valeriy').gaps).toEqual([
      16 + 6 + 20 + 6 + 33 + 10,
    ])
  })
})

describe('Mitya (kqmsim b6d8459, fa5a7f3)', () => {
  it('press Skill 29 frames (30 into the Burst, live 7.3), its hit at 23; hold 57 (55 into a Normal), its hit at 36', () => {
    const press = play('Mitya E Q', 'Mitya')
    expect(press.gaps).toEqual([30])
    expect(press.hitAt('Skill (Press)', 0)).toBe(23)
    const hold = play('Mitya hE N1', 'Mitya')
    expect(hold.gaps).toEqual([55])
    expect(hold.hitAt('Skill (Hold)', 0)).toBe(36)
  })
  it('Burst 130 frames (109 into a Normal), its hit at 116', () => {
    const { gaps, hitAt } = play('Mitya Q N1', 'Mitya')
    expect(gaps).toEqual([109])
    expect(hitAt('Burst', 0)).toBe(116)
  })
  it('the Charged Attack’s windup: 13 from Idle, none out of a Normal Attack, 11 out of the Burst', () => {
    expect(play('Mitya CA', 'Mitya').hitAt('Charged Attack', 0)).toBe(42 + 13)
    expect(play('Mitya N1 CA', 'Mitya').hitAt('Charged Attack', 1)).toBe(42)
    expect(play('Mitya Q CA', 'Mitya').hitAt('Charged Attack', 1)).toBe(42 + 11)
  })
  it('Normal Attacks: 28 and 33 into the next, 51 after N3; with the Overload core each cancels at its hit', () => {
    expect(play('Mitya N3 Q', 'Mitya').gaps).toEqual([28 + 33 + 32])
    // (hold Skill: Overload; the next E is the recast, 1 frame)
    expect(play('Mitya hE N3 E', 'Mitya').gaps).toEqual([55, 19 + 20 + 32])
  })
  it('the recast takes 1 frame within 283 + 90 frames of the core; the Steady core pulses every 88 frames', () => {
    const recast = play('Mitya E W6 E W1', 'Mitya')
    const [first, second] = recast.sim.actions.filter((a) => a.text === 'E')
    expect(second.frames).toBe(1)
    expect(second.start - (first.start + 22)).toBeLessThan(373)
    const pulses = run('Mitya E W10', ['Mitya'])
      .hits.filter((h) => h.label === 'Skill Pulse')
      .map((h) => h.t)
    expect(pulses.slice(0, 3)).toEqual([22 + 88, 22 + 176, 22 + 264])
  })
})

describe('Tsaritsa: the Blessing of Honor (kqmsim fbf58db, live 7.3 where it differs)', () => {
  it('hold Skill 55 frames, its hit at 45; The Evernight Yields to Dawn 113 frames, its hit at 109', () => {
    const { gaps, hitAt } = play('Anastasya hE Q N1', 'Anastasya')
    expect(gaps).toEqual([55, 113])
    expect(hitAt('Skill (Hold)', 0)).toBe(45)
    expect(hitAt('The Evernight Yields to Dawn (Stellar-Conduct)', 1)).toBe(109)
  })
  it('Blessed Spear: 14 / 28 / 34 / 40 into the next attack and 51 into the Skill, with 2 frames of hitlag a hit (none on the fifth)', () => {
    const { gaps } = play('Anastasya hE N5 D', 'Anastasya')
    expect(gaps).toEqual([55, 14 + 2 + 28 + 4 + 34 + 2 + 40 + 6 + 51])
  })
  it('a dash with the Blessing of Honor takes 16 frames', () => {
    expect(play('Anastasya hE D N1', 'Anastasya').gaps).toEqual([55, 16])
  })
})
