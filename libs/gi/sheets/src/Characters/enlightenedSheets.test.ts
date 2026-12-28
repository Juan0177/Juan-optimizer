import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { describe, expect, it } from 'vitest'
import type { DocumentSection } from '../sheet'
import { getCharSheet } from './index'

const i18nKey = (section: DocumentSection) => {
  const text = 'fields' in section ? section.fields[0]?.text : undefined
  return text && typeof text === 'object' && 'props' in text
    ? (text.props as { key18?: string }).key18
    : undefined
}

/**
 * The Enlightenment passive says when Accord is missing (a player report: Ganyu's Accord and a
 * checked Grand Accord switch did nothing, with Shenhe in the party but not Enlightened), and
 * shows the Grand Accord switch only when two Enlightened members pair for it. Zhongli counts as
 * both kinds, so any other Enlightened character will do for him.
 */
describe('Enlightenment passives', () => {
  it.each([
    ['Ganyu', 'enlightened.noAccord.yang'],
    ['Shenhe', 'enlightened.noAccord.yin'],
    ['Zhongli', 'enlightened.noAccord.both'],
  ] as const)('%s', (key, hint) => {
    const { en } = characterFormulas[key]
    const sections = getCharSheet(key, 'F')!.talent.lockedPassive!.sections
    const hints = sections.filter((s) => s.canShow === en.noAccord)
    expect(hints.map(i18nKey)).toEqual([hint])
    const grandAccord = sections.find(
      (s) => 'path' in s && s.path === en.condGrandAccordPath
    )
    expect(grandAccord?.canShow).toBe(en.accord)
  })
})
