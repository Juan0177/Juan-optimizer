import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LOCALE_LOAD_PATH, localeLoadPath } from '@genshin-optimizer/gi/i18n'
import { afterEach, describe, expect, it } from 'vitest'
import { missingLocales } from '../../locales-missing.mjs'

const roots: string[] = []
/** A locale folder as the build copies it: `<language>/<namespace>.json` */
function folder(files: Record<string, string[]>) {
  const root = mkdtempSync(join(tmpdir(), 'locales-'))
  roots.push(root)
  for (const [language, namespaces] of Object.entries(files)) {
    mkdirSync(join(root, language))
    for (const ns of namespaces)
      writeFileSync(join(root, language, `${ns}.json`), '{}')
  }
  return root
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true })
})

describe('locale files a language does not have', () => {
  it("lists each language's hand-written namespaces another one has and it lacks, across the folders", () => {
    const common = folder({ en: ['build', 'loadout'], fr: [] })
    const gi = folder({
      en: ['ui', 'page_team', 'char_Odette'],
      fr: ['ui'],
      de: ['ui', 'page_team', 'char_Odette'],
    })
    const game = folder({
      en: ['charNames_gen'],
      fr: ['charNames_gen'],
      de: ['charNames_gen'],
      tr: ['charNames_gen'],
    })
    expect(missingLocales([common, gi, game])).toEqual({
      de: ['build', 'loadout'],
      fr: ['build', 'char_Odette', 'loadout', 'page_team'],
      tr: ['build', 'char_Odette', 'loadout', 'page_team', 'ui'],
    })
  })

  it('lists for English what only the other languages have (the simulator sentences)', () => {
    const gi = folder({ en: ['ui'], fr: ['simText', 'ui'] })
    expect(missingLocales([gi])).toEqual({ en: ['simText'] })
  })

  it('leaves out the namespaces it is told to (beta content on the released site)', () => {
    const gi = folder({
      en: ['ui', 'char_Odette', 'char_Danica', 'weapon_MoonweaversDawn'],
      fr: ['ui'],
    })
    const isBeta = (ns: string) => /danica|moonweaversdawn/i.test(ns)
    expect(missingLocales([gi], isBeta)).toEqual({ fr: ['char_Odette'] })
  })

  it('lists the game text of a language the game does not have as one, but for our own files', () => {
    const ours = folder({
      en: ['ui'],
      fr: ['ui'],
      pl: ['statKey_gen', 'ui'],
      uk: ['ui'],
    })
    const names = ['charNames_gen', 'char_Odette_gen', 'statKey_gen']
    const game = folder({ en: names, fr: names })
    const missing = missingLocales([ours, game])
    expect(missing).toEqual({ pl: ['*_gen', '!statKey_gen'], uk: ['*_gen'] })
    const loadPath = localeLoadPath(missing)
    expect(loadPath(['pl'], ['char_Odette_gen'])).toBe('')
    expect(loadPath(['pl'], ['statKey_gen'])).toBe(LOCALE_LOAD_PATH)
    expect(loadPath(['uk'], ['statKey_gen'])).toBe('')
    expect(loadPath(['uk'], ['ui'])).toBe(LOCALE_LOAD_PATH)
    expect(loadPath(['fr'], ['char_Odette_gen'])).toBe(LOCALE_LOAD_PATH)
  })

  it('requests none of them (French Team page text), and every other file', () => {
    const loadPath = localeLoadPath({ fr: ['page_team', 'keymap'] })
    expect(loadPath(['fr'], ['page_team'])).toBe('')
    expect(loadPath(['fr'], ['keymap'])).toBe('')
    expect(loadPath(['fr'], ['ui'])).toBe(LOCALE_LOAD_PATH)
    expect(loadPath(['en'], ['page_team'])).toBe(LOCALE_LOAD_PATH)
    expect(loadPath(['de'], ['page_team'])).toBe(LOCALE_LOAD_PATH)
  })
})
