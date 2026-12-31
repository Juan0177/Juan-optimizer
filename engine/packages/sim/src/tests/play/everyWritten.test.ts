import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { cadenceStart, everyNthBursts } from '../../everyNth'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'

const members: CharacterKey[] = ['HuTao', 'Mona', 'Fischl', 'Zhongli']
const names = members.map((characterKey) => ({
  characterKey,
  name: characterKey,
}))
const parse = (text: string, opener?: string) => ({
  ...parseRotation(text, names),
  ...(opener && { opener: parseRotation(opener, names).steps }),
})
/** Each played rotation's actions as they are pressed, one string per rotation */
const rotations = (
  text: string,
  count = 4,
  every: Partial<Record<CharacterKey, number>> = {},
  opener?: string
) => {
  const rotation = parse(text, opener)
  const nth = everyNthBursts(
    rotation,
    every,
    count,
    cadenceStart(rotation.opener, false)
  )
  const sim = simulateRotation({
    rotation: nth?.rotation ?? rotation,
    members,
    constellations: {},
    elements: {
      HuTao: 'pyro',
      Mona: 'hydro',
      Fischl: 'electro',
      Zhongli: 'geo',
    },
    repeats: nth ? 1 : count,
    keep: 'all',
    recordMeters: false,
  })
  const starts = (nth?.rotation.copies ?? []).map(({ start: from }) =>
    Math.min(
      ...sim.actions.filter((a) => (a.index ?? -1) >= from).map((a) => a.start)
    )
  )
  return starts.map((from, k) =>
    sim.actions
      .filter(
        (a) =>
          a.start >= from &&
          a.start < (starts[k + 1] ?? Number.POSITIVE_INFINITY)
      )
      .map((a) => a.text.replace(/\?|\[every=\d\]/g, ''))
      .join(' ')
  )
}

describe('an action every Nth rotation ("Q[every=2]")', () => {
  it('reads how often, from every 2nd to every 6th', () => {
    const read = (text: string) => {
      const { steps, warnings } = parse(`Hu Tao ${text}`)
      return [steps[0].actions.map((a) => a.every), warnings.length]
    }
    expect(read('Q[every=2] E')).toEqual([[2, undefined], 0])
    expect(read('Q?[every=3] N2[every=6] D[ every = 4 ]')).toEqual([
      [3, 6, 4],
      0,
    ])
    expect(read('Q[every=1]')).toEqual([[undefined], 0])
    for (const wrong of ['0', '7', '1.5', 'two', ''])
      expect(read(`Q[every=${wrong}]`)).toEqual([[undefined], 1])
  })

  it('plays a Burst in one of every N rotations, from the first', () => {
    const text = 'Zhongli hE -> Hu Tao E N2 C Q[every=2]'
    expect(rotations(text).map((r) => r.includes('Q'))).toEqual([
      true,
      false,
      true,
      false,
    ])
    expect(
      rotations(text.replace('=2', '=3'), 6).map((r) => r.includes('Q'))
    ).toEqual([true, false, false, true, false, false])
  })

  it('does so for a Skill, an attack string and a dash too', () => {
    expect(rotations('Hu Tao E N2 C -> Mona E[every=2] N1[every=2]')).toEqual([
      'E N2 C E N1',
      'E N2 C',
      'E N2 C E N1',
      'E N2 C',
    ])
    expect(rotations('Hu Tao E N2 C D[every=2]', 2)).toEqual([
      'E N2 C D',
      'E N2 C',
    ])
  })

  it('does not swap to a member with nothing to do', () => {
    const rotation = parse('Hu Tao E N2 C -> Mona E[every=2]')
    const nth = everyNthBursts(rotation, {})!
    expect(nth.loops).toBe(2)
    expect(nth.rotation.steps.map((s) => s.characterKey)).toEqual([
      'HuTao',
      'Mona',
      'HuTao',
    ])
    expect(nth.index).toEqual([0, 1, 2, 3, 0, 1, 2])
  })

  it('plays the fallback in the other rotations, and a group’s', () => {
    expect(rotations('Hu Tao E N2 Q[every=2]/N1', 2)).toEqual([
      'E N2 Q',
      'E N2 N1',
    ])
    expect(rotations('Hu Tao N1 -> Mona E?[every=2]/N3', 2)).toEqual([
      'N1 E',
      'N1 N3',
    ])
    expect(
      rotations('Hu Tao N1 -> Mona [E?[every=2] N1 CA : N3] D', 2)
    ).toEqual(['N1 E N1 CA D', 'N1 N3 D'])
  })

  it('decides a block of steps', () => {
    expect(
      rotations('Hu Tao N1 -> {Mona E?[every=2] N1 | Fischl N3}', 2)
    ).toEqual(['N1 E N1', 'N1 N3'])
  })

  it('goes with a Burst cadence set beside it, the rotation as long as both need', () => {
    const rotation = parse('Hu Tao E Q -> Mona E[every=3] N1')
    expect(everyNthBursts(rotation, { HuTao: 2 })!.loops).toBe(6)
    // (a cadence set for the member's Burst goes before the one written)
    expect(
      rotations('Hu Tao N2 Q[every=2]', 3, { HuTao: 3 }).map((r) =>
        r.includes('Q')
      )
    ).toEqual([true, false, false])
  })

  it('counts an opener that has it as one rotation', () => {
    const text = 'Hu Tao N2 -> Mona E[every=2] N1'
    const has = (opener: string) =>
      rotations(text, 3, {}, opener).map((r) => r.includes('E'))
    expect(has('Mona E')).toEqual([false, true, false])
    expect(has('Zhongli hE')).toEqual([true, false, true])
  })

  it('is off when nothing is written so', () => {
    expect(everyNthBursts(parse('Hu Tao E Q'), {})).toBeUndefined()
  })
})
