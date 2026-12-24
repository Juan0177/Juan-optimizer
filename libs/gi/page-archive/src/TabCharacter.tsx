import { useDataEntryBase } from '@genshin-optimizer/common/database-ui'
import {
  ListToolbar,
  NoMatches,
  SearchField,
  SortByButton,
  VirtualGrid,
} from '@genshin-optimizer/common/ui'
import type { SortConfigs } from '@genshin-optimizer/common/util'
import { sortFunction } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allCharacterRarityKeys,
  allElementKeys,
  allWeaponTypeKeys,
  charKeyToLocGenderedCharKey,
} from '@genshin-optimizer/gi/consts'
import type { ArchiveCharacterOption } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { getCharEle, getCharStat } from '@genshin-optimizer/gi/stats'
import {
  CharacterName,
  CharacterRarityToggle,
  characterMatchesNameSearch,
  ElementToggle,
  iconAsset,
  PICK_TILE_HEIGHT,
  PickTile,
  selectableCharacterKeys,
  useCharacterNameSearchFieldsCache,
  WeaponToggle,
} from '@genshin-optimizer/gi/ui'
import { Box } from '@mui/material'
import { useCallback, useDeferredValue, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CharacterWindow, ElementAndWeapon } from './CharacterWindow'

type SortKey = ArchiveCharacterOption['sortOrderBy']
const sortKeys: SortKey[] = ['name', 'rarity', 'element', 'type']

export default function TabCharacter() {
  const { t } = useTranslation(['ui', 'page_character', 'charNames_gen'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { character } = useDataEntryBase(database.displayArchive)
  const { rarity, element, weaponType, sortOrder, sortOrderBy } = character
  const set = (option: Partial<ArchiveCharacterOption>) =>
    database.displayArchive.set({ character: { ...character, ...option } })
  const [search, setSearch] = useState('')
  const wanted = useDeferredValue(search).trim()
  const names = useCharacterNameSearchFieldsCache(gender)
  const [opened, open] = useState<CharacterKey>()

  const sorted = useMemo(
    () =>
      [...selectableCharacterKeys].sort(
        sortFunction([sortOrderBy, 'name'], sortOrder === 'asc', {
          name: (key) =>
            t(`charNames_gen:${charKeyToLocGenderedCharKey(key, gender)}`),
          rarity: (key) => getCharStat(key).rarity,
          element: (key) => getCharEle(key),
          type: (key) => getCharStat(key).weaponType,
        } as SortConfigs<SortKey, CharacterKey>)
      ),
    [sortOrder, sortOrderBy, t, gender]
  )
  const shown = useMemo(
    () =>
      sorted.filter((key) => {
        const stat = getCharStat(key)
        return (
          (rarity as number[]).includes(stat.rarity) &&
          element.includes(getCharEle(key)) &&
          weaponType.includes(stat.weaponType) &&
          (!wanted || !names || characterMatchesNameSearch(names, key, wanted))
        )
      }),
    [sorted, rarity, element, weaponType, wanted, names]
  )

  const reset = () => {
    setSearch('')
    set({
      rarity: [...allCharacterRarityKeys],
      element: [...allElementKeys],
      weaponType: [...allWeaponTypeKeys],
    })
  }
  const narrowed =
    !!search ||
    rarity.length < allCharacterRarityKeys.length ||
    element.length < allElementKeys.length ||
    weaponType.length < allWeaponTypeKeys.length

  const tile = useCallback(
    (id: string) => {
      const key = id as CharacterKey
      return (
        <PickTile
          data-character-tile=""
          picture={iconAsset(key, gender)}
          rarity={getCharStat(key).rarity}
          name={<CharacterName characterKey={key} gender={gender} />}
          detail={<ElementAndWeapon characterKey={key} />}
          onClick={() => open(key)}
        />
      )
    },
    [gender]
  )
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <ListToolbar
        shown={shown.length}
        total={selectableCharacterKeys.length}
        onReset={narrowed ? reset : undefined}
        end={
          <SortByButton
            sortKeys={sortKeys}
            value={sortOrderBy}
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
          label={t('page_character:toolbar.search', 'Search characters')}
        />
        <ElementToggle
          value={element}
          onChange={(element) => set({ element })}
        />
        <WeaponToggle
          value={weaponType}
          onChange={(weaponType) => set({ weaponType })}
        />
        <CharacterRarityToggle
          value={rarity}
          onChange={(rarity) => set({ rarity })}
        />
      </ListToolbar>
      {!shown.length && (
        <NoMatches
          title={t('page_character:empty.noMatches', 'No matching characters')}
          onClear={reset}
        />
      )}
      <VirtualGrid
        ids={shown}
        minWidth={220}
        rowHeight={PICK_TILE_HEIGHT}
        gap={8}
      >
        {tile}
      </VirtualGrid>
      <CharacterWindow characterKey={opened} onClose={() => open(undefined)} />
    </Box>
  )
}
