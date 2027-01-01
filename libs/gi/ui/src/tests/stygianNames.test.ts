import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { stygianBosses, stygianSeasons } from '@genshin-optimizer/engine/fight'
import { describe, expect, it } from 'vitest'

const locales = join(__dirname, '../../../localization/assets/locales')
const languages = [
  'ar',
  'chs',
  'cht',
  'de',
  'en',
  'es',
  'fr',
  'id',
  'it',
  'ja',
  'ko',
  'pl',
  'pt',
  'ru',
  'th',
  'uk',
  'vi',
]

/** Names the beta's own text has not translated yet, so in English until it does */
const UNTRANSLATED: Partial<Record<string, readonly string[]>> = {
  ja: ['1015061', '1015062', '5269015'],
}

describe('Stygian Onslaught names', () => {
  const read = (lang: string) =>
    JSON.parse(readFileSync(join(locales, lang, 'stygian.json'), 'utf8')) as {
      boss: Record<string, string>
      season: Record<string, string>
    }
  const english = read('en')
  const entries = [
    ...stygianBosses.map((b) => ['boss', b.id] as const),
    ...stygianSeasons.map((s) => ['season', s.id] as const),
  ]

  it.each(
    languages
  )('names every boss and season in %s, never by its id', (lang) => {
    const names = read(lang)
    for (const [kind, id] of entries) {
      const name = names[kind][id]
      expect(
        typeof name === 'string' && name.trim().length > 0,
        `${kind} ${id}`
      ).toBe(true)
      expect(name, `${kind} ${id}`).not.toBe(id)
    }
  })

  it.each([
    'chs',
    'cht',
    'ja',
    'ko',
    'ru',
    'th',
  ])('translates every name in %s, none left in English', (lang) => {
    const names = read(lang)
    const same = entries.flatMap(([kind, id]) =>
      names[kind][id] === english[kind][id] ? [String(id)] : []
    )
    expect(same.sort()).toEqual([...(UNTRANSLATED[lang] ?? [])].sort())
  })
})
