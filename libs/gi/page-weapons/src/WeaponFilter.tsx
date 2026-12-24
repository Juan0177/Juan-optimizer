import { useDataEntryBase } from '@genshin-optimizer/common/database-ui'
import {
  type BulkAction,
  BulkActionsMenu,
  filterToggleValue,
  SolidToggleButtonGroup,
  ToggleButtonCount,
} from '@genshin-optimizer/common/ui'
import { bulkCatTotal, handleMultiSelect } from '@genshin-optimizer/common/util'
import {
  allLocationCharacterKeys,
  allRarityKeys,
  ascensionMaxLevel,
  weaponMaxAscension,
} from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import {
  askConfirm,
  changeWeapons,
  showUndoToast,
  useDeleteGear,
  WeaponRarityToggle,
  WornByFilter,
  wornByCount,
} from '@genshin-optimizer/gi/ui'
import DeleteForeverIcon from '@mui/icons-material/DeleteForever'
import KeyboardDoubleArrowUpIcon from '@mui/icons-material/KeyboardDoubleArrowUp'
import LockIcon from '@mui/icons-material/Lock'
import LockOpenIcon from '@mui/icons-material/LockOpen'
import { Box, ToggleButton } from '@mui/material'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

const lockedValues = ['locked', 'unlocked'] as const
const lockedHandler = handleMultiSelect([...lockedValues])

const maxedOut = (weapon: ICachedWeapon) => {
  const ascension = weaponMaxAscension[getWeaponStat(weapon.key).rarity]
  return { ascension, level: ascensionMaxLevel[ascension] }
}

const sameValue = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((x) => b.includes(x))
    : a === b

/** What of a weapon's filters is on: how many in the panel, and whether any at all */
export function useWeaponFiltersOn() {
  const database = useDatabase()
  const state = useDataEntryBase(database.displayWeapon)
  // (what Reset restores)
  const defaults = useMemo(
    () => database.displayWeapon.init(database),
    [database]
  )
  const changed = (key: keyof typeof state) =>
    !sameValue(state[key], defaults[key])
  const panel =
    Number(changed('rarity')) + Number(changed('locked')) + wornByCount(state)
  return { panel, any: panel > 0 || changed('weaponType') }
}

/** The filters under the toolbar: rarity, lock, and who wears it */
export function WeaponFilters({ weaponIds }: { weaponIds: string[] }) {
  const { t } = useTranslation(['page_weapon', 'ui'])
  const database = useDatabase()
  const state = useDataEntryBase(database.displayWeapon)
  const { rarity, locked } = state

  const { rarityTotal, lockedTotal, equippedTotal, locationTotal } =
    useMemo(() => {
      const shown = new Set(weaponIds)
      const catKeys = {
        rarityTotal: allRarityKeys,
        lockedTotal: ['locked', 'unlocked'],
        equippedTotal: ['equipped', 'unequipped'],
        locationTotal: [...allLocationCharacterKeys, ''],
      } as const
      return bulkCatTotal(catKeys, (ct) =>
        database.weapons.entries.forEach(([id, { key, lock, location }]) => {
          const counts = [
            ct.rarityTotal[getWeaponStat(key).rarity],
            ct.lockedTotal[lock ? 'locked' : 'unlocked'],
            ct.equippedTotal[location ? 'equipped' : 'unequipped'],
            ct.locationTotal[location],
          ]
          for (const count of counts) {
            count.total++
            if (shown.has(id)) count.current++
          }
        })
      )
    }, [database, weaponIds])

  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 1.5,
        '& > *': { minWidth: 0 },
      }}
    >
      <WeaponRarityToggle
        fullWidth
        sx={{ flex: '2 1 340px' }}
        onChange={(rarity) => database.displayWeapon.set({ rarity })}
        value={rarity}
        totals={rarityTotal}
      />
      <SolidToggleButtonGroup
        quiet
        fullWidth
        size="small"
        sx={{ flex: '1 1 256px' }}
        value={filterToggleValue(locked, lockedValues)}
      >
        {lockedValues.map((v) => (
          <ToggleButton
            key={v}
            value={v}
            onClick={() =>
              database.displayWeapon.set({ locked: lockedHandler(locked, v) })
            }
          >
            {v === 'locked' ? (
              <LockIcon fontSize="small" />
            ) : (
              <LockOpenIcon fontSize="small" />
            )}
            <span>{t(`ui:${v}`)}</span>
            <ToggleButtonCount>{lockedTotal[v]}</ToggleButtonCount>
          </ToggleButton>
        ))}
      </SolidToggleButtonGroup>
      <WornByFilter
        value={state}
        onChange={(wornBy) => database.displayWeapon.set(wornBy)}
        names={{
          unequipped: t('filters.unequipped'),
          equipped: t('filters.equipped'),
        }}
        totals={equippedTotal}
        characterTotals={locationTotal}
        buttonsSx={{ flex: '1 1 284px' }}
        charactersSx={{ flex: '1 1 200px' }}
      />
    </Box>
  )
}

/** Level up / delete / lock / unlock every weapon that matches the current filters. */
export function WeaponBulkActions({ weaponIds }: { weaponIds: string[] }) {
  const { t } = useTranslation(['page_weapon', 'ui'])
  const database = useDatabase()
  const deleteGear = useDeleteGear()
  const groups = useMemo(() => {
    const weapons = weaponIds.flatMap((id) => database.weapons.get(id) ?? [])
    const ids = (which: (weapon: ICachedWeapon) => boolean) =>
      weapons.filter(which).map(({ id }) => id)
    return {
      level: ids((weapon) => weapon.level < maxedOut(weapon).level),
      lock: ids(({ lock }) => !lock),
      unlock: ids(({ lock }) => lock),
      delete: ids(({ lock, location }) => !lock && !location),
    }
  }, [weaponIds, database])

  const actions: BulkAction[] = [
    {
      key: 'level',
      icon: <KeyboardDoubleArrowUpIcon />,
      label: t('bulk.levelMax'),
      count: groups.level.length,
      run: () => {
        const undo = changeWeapons(database, groups.level, maxedOut)
        showUndoToast({
          message: t('bulk.levelled', {
            count: groups.level.length,
            defaultValue_one: '{{count}} weapon at its max level',
            defaultValue_other: '{{count}} weapons at their max level',
          }),
          undo,
        })
      },
    },
    {
      key: 'lock',
      icon: <LockIcon />,
      label: t('bulk.lock'),
      count: groups.lock.length,
      run: () => {
        const undo = changeWeapons(database, groups.lock, () => ({
          lock: true,
        }))
        showUndoToast({
          message: t('bulk.locked', {
            count: groups.lock.length,
            defaultValue_one: '{{count}} weapon locked',
            defaultValue_other: '{{count}} weapons locked',
          }),
          undo,
        })
      },
    },
    {
      key: 'unlock',
      icon: <LockOpenIcon />,
      label: t('bulk.unlock'),
      count: groups.unlock.length,
      run: () => {
        const undo = changeWeapons(database, groups.unlock, () => ({
          lock: false,
        }))
        showUndoToast({
          message: t('bulk.unlocked', {
            count: groups.unlock.length,
            defaultValue_one: '{{count}} weapon unlocked',
            defaultValue_other: '{{count}} weapons unlocked',
          }),
          undo,
        })
      },
    },
    {
      key: 'delete',
      icon: <DeleteForeverIcon />,
      label: t('bulk.delete'),
      count: groups.delete.length,
      danger: true,
      run: async () => {
        const count = groups.delete.length
        const sure = await askConfirm({
          title: t('bulk.deleteTitle', {
            count,
            defaultValue_one: 'Delete {{count}} weapon?',
            defaultValue_other: 'Delete {{count}} weapons?',
          }),
          detail: t(
            'bulk.deleteDetail',
            'All that match your filters go, except the locked and the equipped ones.'
          ),
          action: t('bulk.deleteAction', 'Delete'),
          danger: true,
        })
        if (sure) deleteGear({ weaponIds: groups.delete })
      },
    },
  ]

  return (
    <BulkActionsMenu
      label={t('bulk.title')}
      hint={t('bulk.hint', { count: weaponIds.length })}
      actions={actions}
      disabled={!weaponIds.length}
    />
  )
}
