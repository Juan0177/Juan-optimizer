import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { FightStart } from '../rotationFirst'
import {
  automaticOpener,
  fightStart,
  firstRotationLike,
  firstRotationStarts,
  learningCost,
  missingSkills,
  openerParts,
  openerTiming,
  plainOpener,
  withoutBursts,
} from '../rotationFirst'

const members = (['Bennett', 'Xiangling', 'Danica'] as CharacterKey[]).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const words = (text: string) => rotationWords(text, members)
const loop = 'Danica Q -> Bennett E Q -> Xiangling Q E N3 -> Danica'
const complete = 'Danica E Q -> Bennett E Q -> Xiangling Q E N3 -> Danica'
const steady: FightStart = { counted: false, zeroEnergy: false }

describe('a rotation’s first round', () => {
  it('is its round without Bursts with no Energy, a visit that was only one left out', () => {
    expect(wordsRotationText(withoutBursts(words(loop)))).toBe(
      'Bennett E -> Xiangling E N3'
    )
  })
  it('sets up the Skill nobody plays in the rotation, one in a group or a fallback counting', () => {
    const missing = (text: string) =>
      missingSkills(words(text)).map((s) => s.characterKey)
    expect(missing(loop)).toEqual(['Danica'])
    expect(missing('Danica Q/E -> Bennett 2[N1 E] -> Danica')).toEqual([])
    expect(missing('Danica -> Bennett Q -> Danica')).toEqual(['Bennett'])
  })
  it('leaves out a Skill its Burst was to make ready, and keeps the Bursts asked for', () => {
    const own = words('Danica E Q N1 E E -> Bennett Q E N1 -> Danica')
    expect(wordsRotationText(withoutBursts(own))).toBe(
      'Danica E N1 -> Bennett E N1'
    )
    expect(wordsRotationText(withoutBursts(own, ['Danica']))).toBe(
      'Danica E Q N1 E E -> Bennett E N1'
    )
    // (…not one its Normal Attacks make ready)
    const filled = words('Danica E Q N4 E 2[N2 E] -> Bennett E Q -> Danica')
    expect(wordsRotationText(withoutBursts(filled))).toBe(
      'Danica E N4 E 2[N2 E] -> Bennett E'
    )
  })
  it('is worked out for a rotation that needs one, and only then', () => {
    const opener = (text: string, start: Partial<FightStart> = {}) =>
      automaticOpener(words(text), { ...steady, ...start })
    for (const start of [{}, { counted: true }, { zeroEnergy: true }])
      expect(opener(complete, start)).toBeUndefined()
    expect(opener(loop)).toEqual({ text: 'Danica E', counted: false })
    expect(opener(loop, { counted: true })).toEqual({
      text: 'Danica E Q -> Bennett E Q -> Xiangling Q E N3',
      counted: true,
    })
    expect(opener(loop, { zeroEnergy: true })).toEqual({
      text: 'Danica E -> Bennett E -> Xiangling E N3',
      counted: false,
    })
  })
  it('is written out where the tab would add one with no Energy and count it', () => {
    const start = fightStart({ edits: {}, rotations: 6 }, true)
    expect(start).toEqual({ counted: false, zeroEnergy: true, fromStart: true })
    expect(automaticOpener(words(complete), start)).toEqual({
      text: 'Danica E -> Bennett E -> Xiangling E N3',
      counted: false,
    })
    // (counted, it is the one the tab adds)
    const counted = { ...start, counted: true }
    expect(automaticOpener(words(complete), counted)).toBeUndefined()
  })
  it('is always written out with no Energy at the start', () => {
    expect(plainOpener(words(complete), steady)).toBeUndefined()
    expect(
      plainOpener(words(complete), { counted: false, zeroEnergy: true })
    ).toEqual({
      text: 'Danica E -> Bennett E -> Xiangling E N3',
      counted: false,
    })
  })
  it('is looked for from its setup, each member’s Skill before it and those given', () => {
    const starts = firstRotationStarts(
      words(loop),
      steady,
      members,
      ['Bennett N1 E -> Danica E'],
      []
    ).map(wordsRotationText)
    expect(starts[0]).toBe('Danica E')
    expect(starts).toContain('Bennett N1 E -> Danica E')
    expect(starts).toContain('Danica E -> Bennett E')
    expect(starts).toContain('Danica E -> Bennett hE')
    expect(new Set(starts).size).toBe(starts.length)
  })
  it('with no Energy also from a round with the Bursts of some or all of them', () => {
    const starts = firstRotationStarts(
      words(complete),
      { counted: true, zeroEnergy: true },
      members,
      [],
      []
    ).map(wordsRotationText)
    expect(starts.slice(0, 8)).toEqual([
      'Danica E -> Bennett E -> Xiangling E N3',
      'Danica E Q -> Bennett E -> Xiangling E N3',
      'Danica E -> Bennett E Q -> Xiangling E N3',
      'Danica E -> Bennett E -> Xiangling Q E N3',
      'Danica E Q -> Bennett E Q -> Xiangling E N3',
      'Danica E Q -> Bennett E -> Xiangling Q E N3',
      'Danica E -> Bennett E Q -> Xiangling Q E N3',
      'Danica E Q -> Bennett E Q -> Xiangling Q E N3',
    ])
  })
  it('is like that of the rotation it is a change of, unless both change the same thing', () => {
    const like = (text: string, opener: string) => {
      const steps = firstRotationLike(
        words(text),
        words(complete),
        words(opener)
      )
      return steps && wordsRotationText(steps)
    }
    // (a Normal Attack before Danica's Skill, and Bennett's Burst is there in time)
    const begun = 'Danica N1 E -> Bennett E Q -> Xiangling E N3'
    expect(like(complete, begun)).toBe(begun)
    expect(
      like('Danica E Q -> Bennett E Q -> Xiangling Q E N4 -> Danica', begun)
    ).toBe('Danica N1 E -> Bennett E Q -> Xiangling E N4')
    expect(
      like('Danica N2 E Q -> Bennett E Q -> Xiangling Q E N3 -> Danica', begun)
    ).toBeUndefined()
  })
  it('takes a template’s setup, not a whole first rotation of one', () => {
    const template = (opener: string) => ({
      name: 't',
      members: ['Bennett', 'Xiangling', 'Danica'] as CharacterKey[],
      rotation: loop,
      opener,
    })
    const starts = (opener: string) =>
      firstRotationStarts(words(complete), steady, members, [], [
        template(opener),
      ] as never).map(wordsRotationText)
    expect(starts('Xiangling N1 E')).toContain('Xiangling N1 E')
    const long = 'Xiangling E -> Bennett E -> Xiangling N1 -> Danica E'
    expect(starts(long)).not.toContain(long)
  })
})

describe('how a fight begins', () => {
  it('has its first round among those counted only from the start, where the timing counts it', () => {
    const begins = (timing: object) =>
      fightStart({ edits: {}, ...timing }, false)
    expect(begins({})).toEqual({ ...steady, fromStart: false })
    expect(begins({ countOpener: true })).toEqual(begins({}))
    expect(begins({ rotations: 6 })).toEqual({ ...steady, fromStart: true })
    expect(begins({ rotations: 6, countOpener: true })).toEqual({
      ...steady,
      counted: true,
      fromStart: true,
    })
  })
})

describe('a timing with a first round of its own', () => {
  const counted = { text: 'Danica E', counted: true }
  const before = { text: 'Danica E', counted: false }
  it('counts it, or stops counting it, only where the timing does not play it so yet', () => {
    const first = { edits: {}, rotations: 6 }
    expect(openerTiming(first, counted)).toEqual({
      ...first,
      countOpener: true,
    })
    expect(openerTiming({ ...first, countOpener: true }, before)).toEqual(first)
    const has = { ...first, countOpener: true }
    expect(openerTiming(has, counted)).toBe(has)
    expect(openerTiming(first, before)).toBe(first)
    expect(openerTiming(has, undefined)).toBe(has)
  })
  it('leaves the steady pace as it is: nothing is counted there', () => {
    const steady = { edits: {}, countOpener: true }
    expect(openerTiming(steady, before)).toBe(steady)
  })
})

describe('a first round read against its rotation', () => {
  const read = (opener: string, rotation = loop) => {
    const { kind, setup, without } = openerParts(words(opener), words(rotation))
    return [kind, wordsRotationText(setup), without]
  }
  it('is the rotation as it is or without some Bursts, after a setup or not', () => {
    expect(read('Danica E Q -> Bennett E Q -> Xiangling Q E N3')).toEqual([
      'round',
      'Danica E',
      [],
    ])
    expect(
      read(
        'Xiangling E -> Danica E Q -> Bennett E Q -> Xiangling Q E N3',
        complete
      )
    ).toEqual(['round', 'Xiangling E', []])
    expect(read('Danica E -> Bennett E -> Xiangling Q E N3', complete)).toEqual(
      ['round', '', ['Danica', 'Bennett']]
    )
    expect(read('Danica E -> Bennett E -> Xiangling E N3', complete)).toEqual([
      'round',
      '',
      ['Danica', 'Bennett', 'Xiangling'],
    ])
    expect(read('Danica E -> Bennett E -> Xiangling Q E N3')).toEqual([
      'round',
      'Danica E',
      ['Danica', 'Bennett'],
    ])
  })
  it('is only a setup, or a round of its own', () => {
    expect(read('Danica E')).toEqual(['setup', 'Danica E', []])
    expect(read('Danica E -> Bennett E Q -> Xiangling N5 D N1')).toEqual([
      'own',
      '',
      [],
    ])
  })
  it('costs its player more the more of it there is to learn', () => {
    const cost = (opener: string, rotation = complete) =>
      learningCost(words(opener), words(rotation))
    expect(cost('')).toBe(0)
    expect(cost('Danica E -> Bennett E -> Xiangling E N3')).toBe(0)
    // (the Skill it goes on from has to be there)
    expect(cost('Danica E', loop)).toBe(0)
    expect(cost('Danica E -> Bennett E', loop)).toBeGreaterThan(0)
    expect(cost('Bennett E')).toBeGreaterThan(0)
    expect(cost('Bennett E -> Danica E')).toBeGreaterThan(cost('Bennett E'))
    expect(
      cost('Danica E N1 -> Bennett E N1 -> Xiangling E N3')
    ).toBeGreaterThan(0)
  })
})
