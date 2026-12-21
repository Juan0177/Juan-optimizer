import { rotationChanges } from '@genshin-optimizer/engine/optimizers/rotation'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { changeItems, wordChanges } from './RotationChangeTags'

// (the default text, filled in: what the dialog shows in English)
const t = ((_key: string, a: unknown, b?: Record<string, unknown>) => {
  const [text, values] =
    typeof a === 'string'
      ? [a, b ?? {}]
      : [
          (a as { defaultValue: string }).defaultValue,
          a as Record<string, unknown>,
        ]
  return text.replace(/\{\{(\w+)\}\}/g, (_, k) => String(values[k]))
}) as unknown as TFunction

const names = (['Raiden', 'Xingqiu', 'Bennett'] as CharacterKey[]).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const items = (from: string, to: string, er?: [object, object]) => {
  const a = rotationWords(from, names)
  const b = rotationWords(to, names)
  return changeItems(
    t,
    rotationChanges({ steps: a, er: er?.[0] }, { steps: b, er: er?.[1] }),
    a,
    b
  )
}

describe('wordChanges', () => {
  it('tells words added (before the next, or after the last), dropped and swapped', () => {
    expect(wordChanges(['E', 'Q'], ['N2', 'E', 'Q'])).toEqual([
      { kind: 'add', words: ['N2'], before: 'E' },
    ])
    expect(wordChanges(['E', 'Q'], ['E', 'Q', 'N1'])).toEqual([
      { kind: 'add', words: ['N1'], after: 'Q' },
    ])
    expect(wordChanges(['E', 'N3', 'Q'], ['E', 'Q'])).toEqual([
      { kind: 'drop', words: ['N3'] },
    ])
    expect(wordChanges(['E', 'N3', 'Q'], ['E', 'N2', 'Q'])).toEqual([
      { kind: 'swap', from: ['N3'], to: ['N2'] },
    ])
    expect(wordChanges(['E', 'Q'], ['E', 'Q'])).toEqual([])
  })
})

describe('changeItems', () => {
  it("names a member's added words and skill changes, which rotationChanges doesn't tell apart", () => {
    expect(
      items('Raiden E -> Xingqiu E Q', 'Raiden N2 E -> Xingqiu E Q')
    ).toEqual([{ characterKey: 'Raiden', text: 'Adds N2 before E' }])
    expect(
      items('Raiden E -> Xingqiu E Q', 'Raiden hE -> Xingqiu E Q')
    ).toEqual([{ characterKey: 'Raiden', text: 'E → hE' }])
  })
  it('tells the order, visits and Burst cadence without repeating their words', () => {
    expect(
      items('Raiden E -> Xingqiu E Q', 'Xingqiu E Q -> Raiden E')[0]
    ).toEqual({ text: 'Another order' })
    // (the visit's words are the visit: not "Adds E" too)
    expect(
      items(
        'Raiden E -> Bennett E Q -> Xingqiu E Q',
        'Raiden E -> Bennett E Q -> Xingqiu E Q -> Bennett E'
      )
    ).toEqual([{ characterKey: 'Bennett', text: 'On the field 1 → 2 times' }])
    const cadence = items('Raiden E -> Xingqiu E Q', 'Raiden E -> Xingqiu E Q?')
    expect(cadence).toEqual([
      { characterKey: 'Xingqiu', text: 'Burst when ready' },
    ])
  })
  it('ends with Energy Recharge needs that moved, marked as such', () => {
    expect(
      items('Raiden E -> Xingqiu E Q', 'Raiden N2 E -> Xingqiu E Q', [
        { Xingqiu: 200 },
        { Xingqiu: 170 },
      ])
    ).toEqual([
      { characterKey: 'Raiden', text: 'Adds N2 before E' },
      {
        characterKey: 'Xingqiu',
        text: 'ER 200 → 170%',
        er: true,
        freed: true,
      },
    ])
  })
})
