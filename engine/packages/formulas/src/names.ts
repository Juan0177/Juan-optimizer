import type {
  ArtifactSetKey,
  CharacterSheetKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'

export type TransValues = Record<string, string | number>
export type TransName = {
  readonly ns: string
  readonly key18: string
  readonly values?: TransValues | undefined
}

export function isTransName(value: unknown): value is TransName {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  return (
    typeof v['ns'] === 'string' &&
    typeof v['key18'] === 'string' &&
    !('$$typeof' in v)
  )
}

export const st = (key18: string, values?: TransValues): TransName => ({
  ns: 'sheet',
  key18,
  values,
})
export const stg = (key18: string): TransName => ({ ns: 'sheet_gen', key18 })

type TransNames = [
  gen: (key18: string) => TransName,
  plain: (key18: string, values?: TransValues) => TransName,
]
export type CharTransKey =
  | CharacterSheetKey
  | 'TravelerM'
  | 'TravelerF'
  | 'TravelerAnemo'
  | 'TravelerGeo'
  | 'TravelerElectro'
  | 'TravelerDendro'
  | 'TravelerHydro'
  | 'TravelerPyro'
  | 'TravelerCryo'
  | 'Traveler'
export function trans(typeKey: 'char', key: CharTransKey): TransNames
export function trans(typeKey: 'weapon', key: WeaponKey): TransNames
export function trans(typeKey: 'artifact', key: ArtifactSetKey): TransNames
export function trans(
  typeKey: 'char' | 'weapon' | 'artifact',
  key: CharTransKey | WeaponKey | ArtifactSetKey
): TransNames {
  const nogen =
    (typeKey === 'char' && key === 'Somnia') ||
    (typeKey === 'weapon' && key === 'QuantumCatalyst')
  return [
    (key18) => ({
      ns: nogen ? `${typeKey}_${key}` : `${typeKey}_${key}_gen`,
      key18,
    }),
    (key18, values) => ({ ns: `${typeKey}_${key}`, key18, values }),
  ]
}

export function charNames(key: CharacterSheetKey) {
  const [chg, ch] = trans('char', key)
  return { chg, ch }
}
