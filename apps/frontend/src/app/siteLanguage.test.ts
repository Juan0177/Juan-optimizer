import {
  dateLocale,
  directionOf,
  htmlLang,
  i18n,
  siteLanguage,
} from '@genshin-optimizer/gi/i18n'
import { describe, expect, it, vi } from 'vitest'

describe('siteLanguage', () => {
  it.each([
    ['zh', 'chs'],
    ['zh-CN', 'chs'],
    ['zh-SG', 'chs'],
    ['zh-Hans-HK', 'chs'],
    ['zh-TW', 'cht'],
    ['zh-HK', 'cht'],
    ['zh-Hant-CN', 'cht'],
    ['chs', 'chs'],
    ['cht', 'cht'],
    ['pt-BR', 'pt-BR'],
    ['en', 'en'],
  ])('%s is %s', (tag, code) => expect(siteLanguage(tag)).toBe(code))
})

it('gives the page a valid lang', () => {
  expect(htmlLang('chs')).toBe('zh-Hans')
  expect(htmlLang('cht')).toBe('zh-Hant')
  expect(htmlLang('ru')).toBe('ru')
  expect(['ar', 'uk', 'en'].map(directionOf)).toEqual(['rtl', 'ltr', 'ltr'])
})

it('counts in Chinese, whatever the browser speaks', () => {
  for (const lng of ['chs', 'cht']) {
    i18n.addResourceBundle(lng, 'counting', { hits_other: '{{count}} 次' })
    for (const count of [0, 1, 2, 5])
      expect(i18n.t('hits', { lng, ns: 'counting', count })).toBe(`${count} 次`)
  }
})

it('writes dates in the language, in the browser’s variant of it', () => {
  const own = vi.spyOn(navigator, 'languages', 'get')
  own.mockReturnValue(['de-AT', 'pt-PT', 'zh-TW'])
  expect(dateLocale('en')).toBe(undefined)
  expect(dateLocale('pt')).toBe('pt-PT')
  expect(dateLocale('cht')).toBe('zh-TW')
  expect(dateLocale('chs')).toBe('zh-Hans')
  expect(dateLocale('fr')).toBe('fr')
  own.mockRestore()
})
