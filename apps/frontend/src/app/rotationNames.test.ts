import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseRotation } from '@genshin-optimizer/engine/sim'
import {
  allCharacterKeys,
  type CharacterKey,
  charKeyToLocGenderedCharKey,
} from '@genshin-optimizer/gi/consts'
import { languageCodeList } from '@genshin-optimizer/gi/i18n'

const NAMES = join(
  __dirname,
  '../../../../libs/gi/dm-localization/assets/locales'
)

describe('a rotation written with the names of each language', () => {
  const fileOf = (language: string) =>
    join(NAMES, language, 'charNames_gen.json')
  // (the others have the English names)
  const ofTheGame = languageCodeList.filter((code) => existsSync(fileOf(code)))
  it.each(ofTheGame)('%s', (language) => {
    const names: Record<string, string> = JSON.parse(
      readFileSync(fileOf(language), 'utf8')
    )
    const all = allCharacterKeys
      .filter((key) => !key.startsWith('Traveler'))
      .map((characterKey: CharacterKey) => ({
        characterKey,
        name:
          names[charKeyToLocGenderedCharKey(characterKey, 'F')] ?? characterKey,
      }))
    const read = all.map((member, i) => {
      const other = all[(i + 1) % all.length]
      const { steps, warnings } = parseRotation(
        `${member.name} E Q -> ${other.name} N2 CA`,
        all
      )
      return [warnings, steps.map((step) => step.characterKey)]
    })
    expect(read).toEqual(
      all.map((member, i) => [
        [],
        [member.characterKey, all[(i + 1) % all.length].characterKey],
      ])
    )
  })
})
