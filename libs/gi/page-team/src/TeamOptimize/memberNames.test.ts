import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseRotation } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'

const LOCALES = join(
  import.meta.dirname,
  '../../../dm-localization/assets/locales'
)
const languages = readdirSync(LOCALES)
const namesIn = (language: string): Record<string, string> =>
  JSON.parse(
    readFileSync(join(LOCALES, language, 'charNames_gen.json'), 'utf8')
  )

describe('character names in a rotation', () => {
  it('are known in every language, whatever the page is in (else: node tools/scripts/char-names.mjs)', () => {
    const isTraveler = (key: string) => key.startsWith('Traveler')
    const keys = Object.keys(namesIn('en')).filter((key) => !isTraveler(key))
    for (const page of ['en', 'ja', 'ru']) {
      const names = namesIn(page)
      const members = [
        ...keys.map((key) => ({ characterKey: key, name: names[key] ?? key })),
        { characterKey: 'TravelerCryo', name: names.TravelerCryoF },
      ] as { characterKey: CharacterKey; name: string }[]
      const unknown = languages.flatMap((language) =>
        Object.entries(namesIn(language)).filter(([key, name]) => {
          const { steps } = parseRotation(`${name} E`, members)
          return (
            steps[0]?.characterKey !== (isTraveler(key) ? 'TravelerCryo' : key)
          )
        })
      )
      expect(unknown, page).toEqual([])
    }
  })
})
