// juanlab: find the best teams, which weapons new TC builds may have: KQM's settings for it
import {
  KQM_WEAPON_LIST,
  kqmWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { WeaponKey, WeaponTypeKey } from '@genshin-optimizer/gi/consts'
import {
  allCharacterKeys,
  allWeaponTypeKeys,
} from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { getCharWeaponType } from '@genshin-optimizer/gi/stats'

const refinementKeys = [
  'refinement4',
  'refinement5',
  'refinementBp',
  'refinementStandard4',
  'refinementStandard5',
] as const

/** Absent ones: KQM's defaults */
export type WeaponSettings = Partial<
  Pick<
    TeamOptKqm,
    | 'excludedWeapons'
    | 'weaponList'
    | 'refinements'
    | (typeof refinementKeys)[number]
  >
>

/** Every weapon of a type KQM's builds may have, at the settings' refinements, in KQM's order */
export function weaponsOfType(
  type: WeaponTypeKey,
  kqm: TeamOptKqm = defaultTeamOptKqm
) {
  const wielder = allCharacterKeys.find((k) => getCharWeaponType(k) === type)!
  return kqmWeapons(wielder, kqm, { all: true })
}

const allWeapons = (): WeaponKey[] =>
  allWeaponTypeKeys.flatMap((type) => weaponsOfType(type).map((w) => w.key))

/** `kqm` with these settings alone changed: absent ones are KQM's defaults again */
export const withWeaponSettings = (
  kqm: TeamOptKqm,
  settings: WeaponSettings
): TeamOptKqm => ({
  ...kqm,
  excludedWeapons: undefined,
  weaponList: undefined,
  refinements: undefined,
  ...Object.fromEntries(refinementKeys.map((k) => [k, defaultTeamOptKqm[k]])),
  ...settings,
})

/** The part of KQM's settings that is kept here */
export function weaponSettingsOf(kqm: TeamOptKqm): WeaponSettings {
  const { excludedWeapons, weaponList, refinements } = kqm
  return {
    ...(excludedWeapons && { excludedWeapons, weaponList }),
    ...(refinements && { refinements }),
    ...Object.fromEntries(
      refinementKeys.flatMap((k) => (kqm[k] === undefined ? [] : [[k, kqm[k]]]))
    ),
  }
}

/** The same for the same settings, however they were made */
export function weaponSettingsKey(settings: WeaponSettings = {}): string {
  const { excludedWeapons, refinements = {} } = settings
  return [
    excludedWeapons ? [...excludedWeapons].sort().join() : 'default',
    ...Object.entries(refinements)
      .map(([k, r]) => `${k}${r}`)
      .sort(),
    ...refinementKeys.map((k) => settings[k] ?? defaultTeamOptKqm[k] ?? ''),
  ].join()
}

const isRefinement = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= 5

/** As stored by the browser: what is not valid is left out; undefined: nothing is */
export function readWeaponSettings(value: unknown): WeaponSettings | undefined {
  const saved = (value ?? {}) as Record<string, unknown>
  const excluded = saved['excludedWeapons']
  const own = (saved['refinements'] ?? {}) as Record<string, unknown>
  if (!Object.keys(saved).length) return undefined
  const all = allWeapons()
  const refinements = Object.fromEntries(
    all.flatMap((k) => (isRefinement(own[k]) ? [[k, own[k]]] : []))
  )
  const settings: WeaponSettings = {
    ...(Array.isArray(excluded) && {
      excludedWeapons: all.filter((k) => excluded.includes(k)),
      weaponList: KQM_WEAPON_LIST,
    }),
    ...(Object.keys(refinements).length && { refinements }),
    ...Object.fromEntries(
      refinementKeys.flatMap((k) =>
        isRefinement(saved[k]) ? [[k, saved[k]]] : []
      )
    ),
  }
  return Object.keys(settings).length ? settings : undefined
}
