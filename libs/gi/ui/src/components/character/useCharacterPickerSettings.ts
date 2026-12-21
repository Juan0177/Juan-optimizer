import {
  allCharacterRarityKeys,
  allElementKeys,
  allWeaponTypeKeys,
} from '@genshin-optimizer/gi/consts'
import { useState } from 'react'
import { emptyFilters, type PickerFilters } from './CharacterPickerFilters'
import { nations } from './characterNation'

export const sortOptions = {
  az: { key: 'name', ascending: false, suffix: 'A–Z' },
  za: { key: 'name', ascending: true, suffix: 'Z–A' },
  newest: { key: 'release', ascending: false, suffix: '↓' },
  oldest: { key: 'release', ascending: true, suffix: '↑' },
  highRarity: { key: 'rarity', ascending: false, suffix: '↓' },
  lowRarity: { key: 'rarity', ascending: true, suffix: '↑' },
  highLevel: { key: 'level', ascending: false, suffix: '↓' },
  lowLevel: { key: 'level', ascending: true, suffix: '↑' },
} as const
export type PickerSort = keyof typeof sortOptions

type PickerSettings = {
  sort?: PickerSort
  filters: PickerFilters
  expanded: boolean
}

function readSettings(key: string): PickerSettings {
  const defaults = { filters: emptyFilters, expanded: false }
  try {
    const stored = localStorage.getItem(key)
    if (!stored) return defaults
    const { sort, filters, expanded }: Partial<PickerSettings> =
      JSON.parse(stored)
    return {
      sort:
        typeof sort === 'string' && Object.keys(sortOptions).includes(sort)
          ? sort
          : undefined,
      expanded: expanded === true,
      filters: {
        nation: nations.find((v) => v === filters?.nation) ?? '',
        element: allElementKeys.filter(
          (v) => Array.isArray(filters?.element) && filters.element.includes(v)
        ),
        weaponType: allWeaponTypeKeys.filter(
          (v) =>
            Array.isArray(filters?.weaponType) && filters.weaponType.includes(v)
        ),
        rarity: allCharacterRarityKeys.find((v) => v === filters?.rarity),
        favorites: filters?.favorites === true,
      },
    }
  } catch {
    return defaults
  }
}

export function useCharacterPickerSettings(mode: 'add' | 'team') {
  const key = `gi.characterPicker.${mode}`
  const [settings, setSettings] = useState(() => readSettings(key))

  function updateSettings(changes: Partial<PickerSettings>) {
    const next = { ...settings, ...changes }
    setSettings(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      // The picker still works when storage is blocked or full.
    }
  }

  return { ...settings, updateSettings }
}
