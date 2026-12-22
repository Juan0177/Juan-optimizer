import {
  parseRotation,
  rotationWords,
  simulateRotation,
  wordsRotationText,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import {
  keepsPlayable,
  rotationEdits,
  rotationVocabulary,
} from '../rotationEdits'
import { searchRotations } from '../rotationSearch'

const names = (keys: readonly CharacterKey[]) =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))

describe('Charged Attacks a search offers', () => {
  const editsOf = (text: string, keys: CharacterKey[]) => {
    const steps = rotationWords(text, names(keys))
    return rotationEdits(steps, rotationVocabulary(steps)).map(
      wordsRotationText
    )
  }
  const played = (
    text: string,
    keys: CharacterKey[],
    constellations: Partial<Record<CharacterKey, number>> = {}
  ) =>
    simulateRotation({
      rotation: parseRotation(text, names(keys)),
      members: keys,
      constellations,
      elements: Object.fromEntries(keys.map((k) => [k, getCharEle(k)])),
      repeats: 1,
      keep: 'all',
    })
  /** What a member plays right before each of its Charged Attacks */
  const playedBefore = (text: string, keys: CharacterKey[]) =>
    parseRotation(text, names(keys)).steps.flatMap(({ actions }) =>
      actions.flatMap((a, i) =>
        a.kind === 'charged' ? [actions[i - 1]?.kind ?? 'start'] : []
      )
    )

  it.each([
    ['Keqing', 'Keqing E N1 E Q 3[N1 CA] N3 -> Bennett E Q -> Keqing'],
    ['HuTao', 'HuTao E 4[N2 CA D] N1 CA Q -> Bennett E Q -> HuTao'],
    ['Wriothesley', 'Wriothesley E N5 CA D N5 CA -> Bennett E Q'],
    ['ShikanoinHeizou', 'ShikanoinHeizou E N3 CA N4 CA Q -> Bennett E Q'],
  ] as const)('%s: each right after a Normal Attack', (key, text) => {
    const keys: CharacterKey[] = [key, 'Bennett']
    const kinds = editsOf(text, keys).flatMap((t) => playedBefore(t, keys))
    expect(kinds.length).toBeGreaterThan(100)
    expect(new Set(kinds)).toEqual(new Set(['normal']))
  })

  it('come with it in one step, for the members that need it', () => {
    const vocabulary = (text: string, key: CharacterKey) =>
      rotationVocabulary(rotationWords(text, names([key, 'Bennett'])))[key]
    expect(vocabulary('Keqing E Q N4 -> Bennett E', 'Keqing')).toContain(
      'N1 CA'
    )
    for (const key of ['Skirk', 'Neuvillette', 'Diluc'] as const)
      expect(vocabulary(`${key} E Q N3 -> Bennett E`, key)).not.toContain(
        'N1 CA'
      )
    expect(
      editsOf('Keqing E Q E N4 -> Bennett E Q', ['Keqing', 'Bennett'])
    ).toContain('Keqing E Q N1 CA E N4 -> Bennett E Q')
  })

  it('go anywhere where a state may free them, for the play to say', () => {
    for (const key of ['Iansan', 'Valeriy'] as const)
      expect(
        editsOf(`${key} E N3 CA Q -> Bennett E Q`, [key, 'Bennett'])
      ).toContain(`${key} E CA N3 CA Q -> Bennett E Q`)
  })

  it.each([
    // (a wait keeps the string)
    ['Keqing E N1 W12f Q N3', 'Keqing E N1 W12f CA Q N3', 0],
    ['Keqing E Q [Q? E : N1] Q? N3', 'Keqing E Q [Q? E : N1] CA Q? N3', 0],
    ['Keqing Q Q?/N1 Q? N3', 'Keqing Q Q?/N1 CA Q? N3', 0],
    // (C6: the first after her third Skill is a special attack, the sixth her string's fifth)
    ['Vesna Q E E E E N5 CA', 'Vesna Q E E E E N6 CA', 6],
  ] as const)('are left to the play where the words don’t tell: %s', (text, edit, constellation) => {
    const keys = [text.split(' ')[0] as CharacterKey]
    expect(editsOf(text, keys)).toContain(edit)
    const { warnings } = played(edit, keys, { [keys[0]]: constellation })
    expect(warnings).toEqual([])
  })

  it('stay as they are in a rotation that has one without', () => {
    const keys: CharacterKey[] = ['Keqing', 'Bennett']
    const edits = editsOf('Keqing E CA Q N3 -> Bennett E Q', keys)
    expect(edits).toContain('Keqing E CA Q N4 -> Bennett E Q')
    expect(
      Math.max(
        ...edits.map(
          (t) => playedBefore(t, keys).filter((k) => k !== 'normal').length
        )
      )
    ).toBe(1)
    const steps = (text: string) => rotationWords(text, names(keys))
    const seed = steps('Keqing E N1 CA Q -> Bennett E Q')
    expect(keepsPlayable(seed, steps('Keqing N1 E CA Q -> Bennett E Q'))).toBe(
      false
    )
    expect(keepsPlayable(seed, steps('Keqing N3 CA E Q -> Bennett E Q'))).toBe(
      true
    )
  })

  it('are never among a search’s best without it, however much they would add', async () => {
    const keys: CharacterKey[] = ['Keqing', 'Bennett']
    const tried: string[] = []
    const { best } = await searchRotations({
      seed: 'Keqing E N1 E Q N4 -> Bennett E Q',
      members: names(keys),
      deadline: Number.POSITIVE_INFINITY,
      maxRounds: 2,
      score: async (texts) =>
        texts.map((text) => {
          const { warnings, hits, frames } = played(text, keys)
          tried.push(text)
          const charged = hits.filter((h) => h.tag === 'charged').length
          const dps = 1 + charged
          return { dps, time: frames / 60, er: {}, warnings }
        }),
    })
    // (the string's last hit before it: only its play tells)
    expect(tried.some((t) => /N5 CA/.test(t))).toBe(true)
    expect(best[0].text).toMatch(/CA/)
    for (const { text } of best)
      expect(played(text, keys).unledCharges).toBeUndefined()
  })
})
