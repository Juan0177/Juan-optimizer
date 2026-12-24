import type {
  ArtCharDatabase,
  ICachedArtifact,
  ICachedWeapon,
} from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { showUndoToast } from '../components/UndoToast'
import { removeGearWithUndo } from './removeGear'

/** Deletes artifacts or weapons at once, with an Undo that puts them back where they were */
export function useDeleteGear() {
  const database = useDatabase()
  const { t } = useTranslation('ui')
  return useCallback(
    (gear: {
      artifactIds?: readonly string[]
      weaponIds?: readonly string[]
    }) => {
      const { count, undo } = removeGearWithUndo(database, gear)
      if (!count) return
      showUndoToast({
        message: gear.weaponIds
          ? t('gear.weaponsDeleted', {
              count,
              defaultValue_one: 'Weapon deleted',
              defaultValue_other: '{{count}} weapons deleted',
            })
          : t('gear.artifactsDeleted', {
              count,
              defaultValue_one: 'Artifact deleted',
              defaultValue_other: '{{count}} artifacts deleted',
            }),
        undo,
      })
    },
    [database, t]
  )
}

/** Changes all these artifacts, and returns what gives each what it had */
export function changeArtifacts(
  database: ArtCharDatabase,
  ids: readonly string[],
  change: Partial<Pick<ICachedArtifact, 'lock' | 'location'>>
) {
  const before = ids.flatMap((id) => database.arts.get(id) ?? [])
  for (const { id } of before) database.arts.set(id, change)
  return () => {
    for (const { id, lock, location } of before)
      if (database.arts.get(id))
        database.arts.set(id, 'lock' in change ? { lock } : { location })
  }
}

/** Changes all these weapons, and returns what gives each what it had */
export function changeWeapons(
  database: ArtCharDatabase,
  ids: readonly string[],
  change: (
    weapon: ICachedWeapon
  ) => Partial<Pick<ICachedWeapon, 'lock' | 'level' | 'ascension'>>
) {
  const before = ids.flatMap((id) => database.weapons.get(id) ?? [])
  for (const weapon of before) database.weapons.set(weapon.id, change(weapon))
  return () => {
    for (const { id, lock, level, ascension } of before)
      if (database.weapons.get(id))
        database.weapons.set(id, { lock, level, ascension })
  }
}
