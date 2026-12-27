import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import type { RotationMember } from '../../parse'
import { parseRotation } from '../../parse'
import { rewriteRotation } from '../../rotationRewrite'

const keys: CharacterKey[] = ['Navia', 'Furina', 'Xiangling', 'Bennett']
const names: RotationMember[] = keys.map((characterKey) => ({
  characterKey,
  name: characterKey,
}))

/** A member's Burst taken out of its steps ("E Q N3": "E N3") */
const without = (who: CharacterKey) => (key: CharacterKey, actions: string) =>
  key === who
    ? actions
        .split(' ')
        .filter((word) => !/^Q/.test(word))
        .join(' ')
    : undefined
const rewritten = (text: string, who: CharacterKey) =>
  rewriteRotation(text, names, {
    step: without(who),
    part: (key, gate) =>
      key === who && gate.kind === 'burst' ? 'else' : undefined,
  })

describe('rewriteRotation', () => {
  it('keeps everything it does not change as written: notes, line breaks, separators', () => {
    const text = '(setup) Navia E Q N3 > Furina EQ,\n  Bennett  E Q (snapshot)'
    expect(rewriteRotation(text, names, { step: () => undefined })).toBe(text)
    expect(rewritten(text, 'Navia')).toBe(
      '(setup) Navia E N3 > Furina EQ,\n  Bennett  E Q (snapshot)'
    )
  })

  it('leaves out a step with nothing to do, and the arrow before it', () => {
    expect(rewritten('Navia E Q -> Bennett Q -> Furina E', 'Bennett')).toBe(
      'Navia E Q -> Furina E'
    )
    expect(rewritten('Bennett Q -> Navia E Q', 'Bennett')).toBe('Navia E Q')
    expect(rewritten('Navia E Q\nBennett Q', 'Bennett')).toBe('Navia E Q')
    expect(rewritten('Bennett Q', 'Bennett')).toBe('')
  })

  it('joins two visits of a member that nothing comes between any more', () => {
    expect(
      rewritten('Navia E -> Bennett Q -> Navia N3 -> Furina E', 'Bennett')
    ).toBe('Navia E N3 -> Furina E')
    // (written so by the player: left as it is)
    expect(rewritten('Navia E -> Navia N3 -> Furina E Q', 'Furina')).toBe(
      'Navia E -> Navia N3 -> Furina E'
    )
  })

  it('loops back to a member that still plays', () => {
    expect(
      rewritten('Bennett Q -> Navia E N3 -> Furina E -> Bennett', 'Bennett')
    ).toBe('Navia E N3 -> Furina E -> Navia')
    expect(rewritten('Bennett E Q -> Navia E N3 -> Bennett', 'Bennett')).toBe(
      'Bennett E -> Navia E N3 -> Bennett'
    )
  })

  it('changes the steps inside blocks, and plays the part of a block its gate always takes', () => {
    const text =
      'Navia E Q -> {Xiangling Q? E -> Bennett E Q | Bennett N1 Q} -> Furina E'
    expect(rewritten(text, 'Bennett')).toBe(
      'Navia E Q -> {Xiangling Q? E -> Bennett E | Bennett N1} -> Furina E'
    )
    const always = (part: 'then' | 'else') =>
      rewriteRotation(text, names, {
        step: () => undefined,
        part: (key, gate) =>
          key === 'Xiangling' && gate.kind === 'burst' ? part : undefined,
      })
    expect(always('then')).toBe(
      'Navia E Q -> Xiangling Q? E -> Bennett E Q -> Furina E'
    )
    expect(always('else')).toBe('Navia E Q -> Bennett N1 Q -> Furina E')
    const onlyThen = 'Navia E -> {Xiangling Q? -> Bennett E} -> Furina E'
    expect(
      rewriteRotation(onlyThen, names, {
        step: () => undefined,
        part: () => 'else',
      })
    ).toBe('Navia E -> Furina E')
  })

  it('tells a step the gate of its block it holds', () => {
    const gates: [CharacterKey, string | undefined][] = []
    rewriteRotation(
      'Xiangling E Q? -> {Xiangling E Q? -> Bennett Q? | Navia Q?}',
      names,
      {
        step: (key, _, gate) => {
          gates.push([key, gate?.text])
          return undefined
        },
      }
    )
    expect(gates).toEqual([
      ['Xiangling', undefined],
      ['Xiangling', 'Q?'],
      ['Bennett', undefined],
      ['Navia', undefined],
    ])
  })

  it('reads back without warnings', () => {
    for (const text of [
      'Navia E Q N3 -> Furina E Q -> Bennett E Q -> Navia',
      '{Xiangling Q? -> Bennett E Q | Bennett N1} -> Navia E Q',
      '{if .Navia.skill.ready: Navia E Q | Furina E Q} -> Bennett E Q',
    ])
      for (const who of keys)
        expect(parseRotation(rewritten(text, who), names).warnings).toEqual([])
  })
})
