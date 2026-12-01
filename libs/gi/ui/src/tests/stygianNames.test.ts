import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { stygianBosses, stygianSeasons } from '@genshin-optimizer/engine/fight'
import { describe, expect, it } from 'vitest'

const locales = join(__dirname, '../../../localization/assets/locales')
const languages = [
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
  'pt',
  'ru',
  'th',
  'vi',
]

describe('Stygian Onslaught names', () => {
  it('names every boss and season in every language', () => {
    for (const lang of languages) {
      const names = JSON.parse(
        readFileSync(join(locales, lang, 'stygian.json'), 'utf8')
      )
      for (const boss of stygianBosses)
        expect(names.boss[boss.id], `${lang} ${boss.id}`).toBeTruthy()
      for (const season of stygianSeasons)
        expect(names.season[season.id], `${lang} ${season.id}`).toBeTruthy()
    }
  })
})
