import { useDataEntryBase } from '@genshin-optimizer/common/database-ui'
import {
  ListToolbar,
  NoMatches,
  SearchField,
  SortByButton,
  VirtualGrid,
} from '@genshin-optimizer/common/ui'
import type { SortConfigs } from '@genshin-optimizer/common/util'
import { catTotal, sortFunction } from '@genshin-optimizer/common/util'
import type { WeaponKey, WeaponSubstatKey } from '@genshin-optimizer/gi/consts'
import {
  allRarityKeys,
  allWeaponKeys,
  allWeaponSubstatKeys,
  allWeaponTypeKeys,
} from '@genshin-optimizer/gi/consts'
import type { ArchiveWeaponOption } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import {
  PICK_TILE_HEIGHT,
  SubstatMultiAutocomplete,
  WeaponRarityToggle,
  WeaponTile,
  WeaponToggle,
  weaponAtMax,
  weaponStats,
} from '@genshin-optimizer/gi/ui'
import { Box } from '@mui/material'
import { useCallback, useDeferredValue, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { WeaponWindow } from './WeaponWindow'

type SortKey = ArchiveWeaponOption['sortOrderBy']
const sortKeys: SortKey[] = ['name', 'rarity', 'type', 'main', 'sub']
const secondary = (key: WeaponKey) =>
  getWeaponStat(key).subStat?.type as WeaponSubstatKey | undefined

export default function TabWeapon() {
  const { t } = useTranslation(['ui', 'page_weapon', 'weaponNames_gen'])
  const database = useDatabase()
  const { weapon } = useDataEntryBase(database.displayArchive)
  const { rarity, weaponType, subStat, sortOrder, sortOrderBy } = weapon
  const set = (option: Partial<ArchiveWeaponOption>) =>
    database.displayArchive.set({ weapon: { ...weapon, ...option } })
  const [search, setSearch] = useState('')
  const wanted = useDeferredValue(search).trim().toLowerCase()
  const [opened, open] = useState<WeaponKey>()

  const sorted = useMemo(() => {
    const stats = new Map(
      allWeaponKeys.map((key) => [key, weaponStats(weaponAtMax(key))])
    )
    const by: SortKey[] =
      sortOrderBy === 'sub' ? ['subType', 'sub'] : [sortOrderBy]
    return [...allWeaponKeys].sort(
      sortFunction([...by, 'name'], sortOrder === 'asc', {
        name: (key) => t(`weaponNames_gen:${key}`),
        type: (key) => getWeaponStat(key).weaponType,
        rarity: (key) => getWeaponStat(key).rarity,
        main: (key) => stats.get(key)?.[0].value ?? 0,
        sub: (key) => stats.get(key)?.[1]?.value ?? 0,
        subType: (key) => secondary(key) ?? '',
      } as SortConfigs<SortKey, WeaponKey>)
    )
  }, [sortOrder, sortOrderBy, t])
  const shown = useMemo(
    () =>
      sorted.filter((key) => {
        const stat = getWeaponStat(key)
        const second = secondary(key)
        return (
          rarity.includes(stat.rarity) &&
          weaponType.includes(stat.weaponType) &&
          (!subStat.length || (!!second && subStat.includes(second))) &&
          (!wanted ||
            t(`weaponNames_gen:${key}`).toLowerCase().includes(wanted))
        )
      }),
    [sorted, rarity, weaponType, subStat, wanted, t]
  )
  const totals = useMemo(() => {
    const now = new Set(shown)
    return catTotal(allWeaponSubstatKeys, (ct) =>
      allWeaponKeys.forEach((key) => {
        const second = secondary(key)
        if (!second) return
        ct[second].total++
        if (now.has(key)) ct[second].current++
      })
    )
  }, [shown])

  const reset = () => {
    setSearch('')
    set({
      rarity: [...allRarityKeys],
      weaponType: [...allWeaponTypeKeys],
      subStat: [],
    })
  }
  const narrowed =
    !!search ||
    !!subStat.length ||
    rarity.length < allRarityKeys.length ||
    weaponType.length < allWeaponTypeKeys.length

  const tile = useCallback(
    (key: string) => (
      <WeaponTile
        withType
        weaponKey={key as WeaponKey}
        onClick={() => open(key as WeaponKey)}
      />
    ),
    []
  )
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <ListToolbar
        shown={shown.length}
        total={allWeaponKeys.length}
        onReset={narrowed ? reset : undefined}
        end={
          <SortByButton
            sortKeys={sortKeys}
            value={sortOrderBy === 'subType' ? 'sub' : sortOrderBy}
            onChange={(sortOrderBy) => set({ sortOrderBy })}
            ascending={sortOrder === 'asc'}
            onChangeAsc={(ascending) =>
              set({ sortOrder: ascending ? 'asc' : 'desc' })
            }
          />
        }
      >
        <SearchField
          autoFocus
          value={search}
          onChange={setSearch}
          label={t('page_weapon:toolbar.search', 'Search weapons')}
        />
        <WeaponToggle
          value={weaponType}
          onChange={(weaponType) => set({ weaponType })}
        />
        <WeaponRarityToggle
          value={rarity}
          onChange={(rarity) => set({ rarity })}
        />
        <Box sx={{ width: { xs: '100%', sm: 190 } }}>
          <SubstatMultiAutocomplete
            fullWidth
            size="small"
            placeholder={t('sortMap.sub')}
            substatKeys={subStat}
            setSubstatKeys={(subStat) => set({ subStat })}
            totals={totals}
            allSubstatKeys={[...allWeaponSubstatKeys]}
          />
        </Box>
      </ListToolbar>
      {!shown.length && (
        <NoMatches
          title={t('page_weapon:empty.noMatches', 'No matching weapons')}
          onClear={reset}
        />
      )}
      <VirtualGrid
        ids={shown}
        minWidth={264}
        rowHeight={PICK_TILE_HEIGHT}
        gap={8}
      >
        {tile}
      </VirtualGrid>
      <WeaponWindow weaponKey={opened} onClose={() => open(undefined)} />
    </Box>
  )
}
