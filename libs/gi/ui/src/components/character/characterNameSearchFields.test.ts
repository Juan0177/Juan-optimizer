import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it, vi } from 'vitest'
import { characterFilterConfigs } from './CharacterSort'
import {
  buildCharacterNameSearchFieldsCache,
  characterMatchesNameSearch,
} from './characterNameSearchFields'

vi.mock('@genshin-optimizer/gi/i18n', async () => {
  const names: Record<string, string> = (
    await import(
      '../../../../dm-localization/assets/locales/en/charNames_gen.json'
    )
  ).default
  return { i18n: { t: (key: string) => names[key.split(':')[1]] ?? key } }
})

const genders = ['F', 'M'] as const

describe('character name search', () => {
  it.each(genders)('picker: Aether and Lumine find the Traveler (%s)', (g) => {
    const fields = buildCharacterNameSearchFieldsCache(g)
    for (const query of ['Aether', 'Lumine', 'Traveler'])
      expect(characterMatchesNameSearch(fields, 'TravelerAnemo', query)).toBe(
        true
      )
    expect(characterMatchesNameSearch(fields, 'Xiao', 'Aether')).toBe(false)
    expect(characterMatchesNameSearch(fields, 'Columbina', 'Lumine')).toBe(
      false
    )
  })

  it.each(genders)('list: Aether and Lumine find the Traveler (%s)', (g) => {
    const { name } = characterFilterConfigs({
      gender: g,
    } as unknown as ArtCharDatabase)
    for (const query of ['aether', 'Lumine'])
      expect(name('TravelerGeo', query, {})).toBe(true)
    expect(name('Xiao', 'Aether', {})).toBe(false)
  })
})
