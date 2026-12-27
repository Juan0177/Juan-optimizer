import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import { describe, expect, it } from 'vitest'
import { countAdjacentSameMember } from '../rotationEdits'
import { partMoves, withTurnOf } from '../rotationPartMoves'
import { mainCombo, mainTurn, rotationParts } from '../rotationStarts'

const members = (['HuTao', 'Bennett', 'Xingqiu', 'Zhongli'] as const).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const parts = rotationParts(members, 'HuTao')
const words = (text: string) => rotationWords(text, members)
const moved = (text: string, sort?: string) =>
  partMoves(words(text), parts)
    .filter((move) => !sort || move.sort === sort)
    .map((move) => wordsRotationText(move.steps))

describe('the rotations a whole visit away', () => {
  const text =
    'Zhongli hE -> Bennett E Q -> Xingqiu E Q -> HuTao E 4[N2 CA] Q -> Zhongli'

  it('a support’s visit played another way', () => {
    expect(moved(text, 'visit')).toContain(
      'Zhongli hE -> Bennett Q E -> Xingqiu E Q -> HuTao E 4[N2 CA] Q -> Zhongli'
    )
  })

  it('the main DPS’s turn with another lead or combo, or its combo more often', () => {
    expect(moved(text, 'lead')).toContain(
      'Zhongli hE -> Bennett E Q -> Xingqiu E Q -> HuTao E Q 4[N2 CA] Q -> Zhongli'
    )
    expect(moved(text, 'combo').length).toBeGreaterThan(3)
    expect(moved(text, 'repeats')).toContain(
      'Zhongli hE -> Bennett E Q -> Xingqiu E Q -> HuTao E 6[N2 CA] Q -> Zhongli'
    )
  })

  it('a support in the middle of the main DPS’s turn: its visit, half of it, or its Skill once more', () => {
    const between = moved(text, 'between')
    for (const one of [
      'Zhongli hE -> Bennett E Q -> HuTao E 2[N2 CA] -> Xingqiu E Q -> HuTao 2[N2 CA] Q -> Zhongli',
      'Zhongli hE -> Bennett E Q -> Xingqiu E -> HuTao E 2[N2 CA] -> Xingqiu Q -> HuTao 2[N2 CA] Q -> Zhongli',
      'Zhongli hE -> Bennett E Q -> Xingqiu E Q -> HuTao E 2[N2 CA] -> Bennett E -> HuTao 2[N2 CA] Q -> Zhongli',
    ])
      expect(between).toContain(one)
  })

  it('that turn is broken off where a combo ends, at a few places only', () => {
    const between = moved(
      text.replace('4[N2 CA]', '9[N2 CA D] N1 J P'),
      'between'
    )
    const turns = between.map((one) =>
      words(one)
        .filter((step) => step.characterKey === 'HuTao')
        .map((step) => step.words)
    )
    for (const [head, tail] of turns) {
      expect(head.at(-1)).not.toMatch(/^[DJ]$/)
      expect(tail[0]).not.toMatch(/^(CA|D|P)/)
    }
    expect(new Set(turns.map(([head]) => head.join(' '))).size).toBeLessThan(7)
  })

  it('a visit in two, one half elsewhere, and two of a member’s as one', () => {
    const apart =
      'Xingqiu E -> Zhongli hE -> Bennett E Q -> Xingqiu Q -> HuTao E 4[N2 CA] Q -> Xingqiu'
    expect(moved(text, 'split')).toContain(apart)
    expect(moved(text, 'sooner')).toContain(
      'Zhongli hE -> HuTao E -> Bennett E Q -> Xingqiu E Q -> HuTao 4[N2 CA] Q -> Zhongli'
    )
    expect(moved(apart, 'join')).toEqual([
      text,
      'Xingqiu E Q -> Zhongli hE -> Bennett E Q -> HuTao E 4[N2 CA] Q -> Xingqiu',
    ])
  })

  it('a Skill’s two presses in two visits, for a kit whose second still counts then', () => {
    const team = (['Mitya', 'Odette', 'Sucrose'] as const).map(
      (characterKey) => ({ characterKey, name: characterKey })
    )
    const pressed = (own: string) =>
      partMoves(rotationWords(own, team), rotationParts(team, 'Mitya'))
        .filter((move) => move.sort === 'presses')
        .map((move) => wordsRotationText(move.steps))
    expect(
      pressed(
        'Odette E E -> Sucrose E -> Mitya hE CA Q CA -> Sucrose N1 -> Mitya CA -> Odette'
      )
    ).toEqual([
      'Odette E E -> Sucrose E -> Mitya CA Q CA E -> Sucrose N1 -> Mitya E CA -> Odette',
      'Odette E E -> Sucrose E -> Mitya E CA Q CA -> Sucrose N1 -> Mitya CA E -> Odette',
    ])
    expect(pressed('Odette E E -> Sucrose E -> Mitya hE CA Q CA')).toEqual([])
    expect(
      moved(
        'HuTao E 2[N2 CA] -> Xingqiu E Q -> HuTao 2[N2 CA] Q -> HuTao',
        'presses'
      )
    ).toEqual([])
  })

  it('never a member twice in a row, nor on the field for two Bursts', () => {
    for (const one of moved(text)) {
      expect(countAdjacentSameMember(words(one), true)).toBe(0)
      for (const { characterKey } of members) {
        const bursts = words(one)
          .filter((step) => step.characterKey === characterKey)
          .flatMap((step) => step.words.filter((word) => /^Q/.test(word)))
        expect(bursts.length).toBeLessThan(characterKey === 'HuTao' ? 3 : 2)
      }
    }
  })
})

describe('the main DPS’s turn', () => {
  it('is its visit with the most hits, and may be another rotation’s', () => {
    const own = words(
      'HuTao E -> Bennett E Q -> Xingqiu E Q -> HuTao 8[N1 CA] -> Zhongli E'
    )
    const other = words(
      'Bennett E Q -> Xingqiu E Q -> Zhongli E -> HuTao E Q 6[N2 CA D]'
    )
    expect(mainTurn(own, 'HuTao')).toBe(3)
    expect(mainCombo(own, 'HuTao')).toBe('N1 CA')
    expect(mainCombo(other, 'HuTao')).toBe('N2 CA')
    expect(withTurnOf(own, other, 'HuTao').map(wordsRotationText)).toEqual([
      'HuTao E -> Bennett E Q -> Xingqiu E Q -> HuTao E Q 6[N2 CA D] -> Zhongli E',
      'HuTao E -> Bennett E Q -> Xingqiu E Q -> HuTao 6[N2 CA D] -> Zhongli E',
    ])
  })
})
