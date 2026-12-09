import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allCharacterKeys,
  allWeaponKeys,
} from '@genshin-optimizer/gi/consts'
import { z } from 'zod'
import type { TeamOptKqm, TeamOptLockedWeapon } from './TeamOpt'

/** KQM's locked weapons per member (before v1.73, one weapon per member: a list of it) */
export const lockedWeaponsSchema = z
  .unknown()
  .optional()
  .transform((record) => {
    if (typeof record !== 'object' || record === null) return undefined
    const result: NonNullable<TeamOptKqm['lockedWeapons']> = {}
    for (const [ck, value] of Object.entries(record)) {
      if (!allCharacterKeys.includes(ck as CharacterKey)) continue
      const list: TeamOptLockedWeapon[] = []
      for (const entry of Array.isArray(value) ? value : [value]) {
        const { key, refinement } =
          typeof entry === 'string'
            ? { key: entry, refinement: undefined }
            : typeof entry === 'object' && entry !== null
              ? (entry as { key?: unknown; refinement?: unknown })
              : {}
        if (
          !allWeaponKeys.includes(key as WeaponKey) ||
          list.some((w) => w.key === key)
        )
          continue
        list.push({
          key: key as WeaponKey,
          ...(typeof refinement === 'number' &&
            Number.isInteger(refinement) &&
            refinement >= 1 &&
            refinement <= 5 && { refinement }),
        })
      }
      if (list.length) result[ck as CharacterKey] = list
    }
    return Object.keys(result).length ? result : undefined
  })

/** KQM's locked artifact sets per member */
export const lockedSetsSchema = z
  .unknown()
  .optional()
  .transform((record) => {
    if (typeof record !== 'object' || record === null) return undefined
    const result: NonNullable<TeamOptKqm['lockedSets']> = {}
    for (const [ck, value] of Object.entries(record)) {
      if (!allCharacterKeys.includes(ck as CharacterKey)) continue
      const sets = [
        ...new Set(
          (Array.isArray(value) ? (value as unknown[]) : []).filter(
            (key): key is ArtifactSetKey =>
              allArtifactSetKeys.includes(key as ArtifactSetKey)
          )
        ),
      ]
      if (sets.length) result[ck as CharacterKey] = sets
    }
    return Object.keys(result).length ? result : undefined
  })
