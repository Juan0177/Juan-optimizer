import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import { describe, expect, it } from 'vitest'
import { inOtherVisits, loopKey, setupOf, wholeLoopKey } from '../rotationLoop'

const members = (['Bennett', 'Xingqiu', 'HuTao'] as const).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const words = (text: string) => rotationWords(text, members)

describe('a rotation in other numbers of the main DPS’s visits', () => {
  const others = (text: string) =>
    inOtherVisits(words(text), 'HuTao').map(wordsRotationText)

  it('is played twice, where it has one', () => {
    expect(others('Bennett E Q -> HuTao E N2 CA -> Bennett')).toEqual([
      'Bennett E Q -> HuTao E N2 CA -> Bennett E Q -> HuTao E N2 CA -> Bennett',
    ])
  })

  it('is cut after each of two, everyone in both: whoever is away with the longest visit', () => {
    const halves = [
      'Bennett E Q -> Xingqiu E Q -> HuTao E N2 CA Q -> Bennett',
      'Xingqiu E Q -> Bennett E -> HuTao N3 CA -> Xingqiu',
    ]
    const whole =
      'Bennett E Q -> Xingqiu E Q -> HuTao E N2 CA Q -> Bennett E -> HuTao N3 CA'
    expect(others(`${whole} -> Bennett`)).toEqual(halves)
    // (the same without its loop back)
    expect(others(whole)).toEqual(halves)
  })

  it('is cut into ones with one of three, and with two in a row', () => {
    expect(
      others(
        'Bennett E Q -> HuTao N1 -> Xingqiu E Q -> HuTao N2 -> Bennett E -> HuTao N3 -> Bennett'
      )
    ).toEqual([
      'Xingqiu E Q -> Bennett E Q -> HuTao N1 -> Xingqiu',
      'Bennett E Q -> Xingqiu E Q -> HuTao N2 -> Bennett',
      'Xingqiu E Q -> Bennett E -> HuTao N3 -> Xingqiu',
      'Xingqiu E Q -> Bennett E -> HuTao N3 -> Bennett E Q -> HuTao N1 -> Xingqiu',
      'Bennett E Q -> HuTao N1 -> Xingqiu E Q -> HuTao N2 -> Bennett',
      'Xingqiu E Q -> HuTao N2 -> Bennett E -> HuTao N3 -> Xingqiu',
    ])
  })

  it('goes back to a member, not to the bracket of a group it begins with', () => {
    expect(
      others(
        '{Xingqiu E | Xingqiu N1} -> Bennett Q -> HuTao N1 -> Bennett E -> HuTao N2 -> Xingqiu'
      )[0]
    ).toMatch(/^\{Xingqiu .*\} -> Bennett Q -> HuTao N1 -> Xingqiu$/)
  })

  it('is none without the main DPS', () => {
    expect(others('Bennett E Q -> Xingqiu E Q -> Bennett')).toEqual([])
  })
})

describe('a rotation written from the middle of a visit', () => {
  const parts = 'HuTao E -> Bennett E Q -> Xingqiu E Q -> HuTao 3[N2 CA] Q'
  const whole = 'Bennett E Q -> Xingqiu E Q -> HuTao 3[N2 CA] Q E'

  it('is the one with that visit in one piece', () => {
    const key = wholeLoopKey(words(`${whole} -> Bennett`))
    expect(key).toBe(loopKey(words(`${whole} -> Bennett`)))
    expect(wholeLoopKey(words(`${parts} -> HuTao`))).toBe(key)
    expect(loopKey(words(`${parts} -> HuTao`))).not.toBe(key)
  })

  it('…not one that doesn’t loop, or with that member’s visits apart', () => {
    for (const other of [
      parts,
      'Bennett E Q -> HuTao E -> Xingqiu E Q -> HuTao 3[N2 CA] Q -> Bennett',
    ])
      expect(wholeLoopKey(words(other))).toBe(loopKey(words(other)))
  })
})

describe('what the supports play before the main DPS', () => {
  const setup = (text: string) =>
    setupOf(words(text), 'HuTao')
      .map((s) => `${s.name} ${s.words.join(' ')}`)
      .join(' -> ')

  it('is what follows its last turn, round the loop', () => {
    const text = 'Bennett E Q -> HuTao E N2 CA -> Xingqiu E Q'
    expect(setup(text)).toBe('Xingqiu E Q -> Bennett E Q')
    expect(setup(`${text} -> Bennett`)).toBe('Xingqiu E Q -> Bennett E Q')
  })

  it('is the shortest where it plays more than once', () => {
    expect(
      setup(
        'Bennett E -> Xingqiu E -> Bennett Q -> HuTao N1 -> Xingqiu Q -> Bennett E N1 -> HuTao N2 -> Bennett'
      )
    ).toBe('Xingqiu Q -> Bennett E N1')
  })
})
