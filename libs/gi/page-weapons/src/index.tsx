import {
  useDataEntryBase,
  useDataManagerValues,
} from '@genshin-optimizer/common/database-ui'
import { useBoolState } from '@genshin-optimizer/common/react-util'
import {
  ListToolbar,
  PageHeader,
  SearchField,
  SortByButton,
  VirtualGrid,
} from '@genshin-optimizer/common/ui'
import { filterFunction, sortFunction } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { initialWeapon, type WeaponSortKey } from '@genshin-optimizer/gi/db'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import {
  GEAR_CARD_WIDTH,
  useDeleteGear,
  WEAPON_CARD_HEIGHT,
  WeaponCard,
  WeaponEditor,
  WeaponListEmpty,
  WeaponSelectionModal,
  WeaponToggle,
  weaponFilterConfigs,
  weaponSortConfigs,
  weaponSortMap,
} from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import AddIcon from '@mui/icons-material/Add'
import { Box, Button } from '@mui/material'
import {
  Suspense,
  useCallback,
  useDeferredValue,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  useWeaponFiltersOn,
  WeaponBulkActions,
  WeaponFilters,
} from './WeaponFilter'

const sortKeys = Object.keys(weaponSortMap) as WeaponSortKey[]

export default function PageWeapon() {
  const { t } = useTranslation(['page_weapon', 'ui', 'weaponNames_gen'])
  const database = useDatabase()
  const {
    sortType,
    ascending,
    weaponType,
    rarity,
    locked,
    showEquipped,
    showInventory,
    locations,
  } = useDataEntryBase(database.displayWeapon)

  const [adding, onAdd, onAddClose] = useBoolState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const deferredSearchTerm = useDeferredValue(searchTerm)

  const [editing, edit] = useState('')

  const weapons = useDataManagerValues(database.weapons)
  const weaponIds = useMemo(
    () =>
      weapons
        .filter(
          filterFunction(
            {
              weaponType,
              rarity,
              name: deferredSearchTerm,
              locked,
              showInventory,
              showEquipped,
              locations,
            },
            weaponFilterConfigs()
          )
        )
        .sort(
          sortFunction(
            weaponSortMap[sortType] ?? [],
            ascending,
            weaponSortConfigs()
          )
        )
        .map((weapon) => weapon.id),
    [
      weapons,
      weaponType,
      rarity,
      deferredSearchTerm,
      locked,
      showInventory,
      showEquipped,
      locations,
      sortType,
      ascending,
    ]
  )

  const deleteGear = useDeleteGear()
  const card = useCallback(
    (weaponId: string) => (
      <WeaponCard
        weaponId={weaponId}
        onClick={edit}
        onDelete={(id) => deleteGear({ weaponIds: [id] })}
        canLock
        canEquip
      />
    ),
    [deleteGear]
  )
  const filtersOn = useWeaponFiltersOn()
  const reset = () => {
    setSearchTerm('')
    database.displayWeapon.set({ action: 'reset' })
  }

  return (
    <Box display="flex" flexDirection="column" gap={1.5}>
      <Suspense fallback={false}>
        <WeaponSelectionModal
          show={adding}
          onHide={onAddClose}
          onSelect={(key: WeaponKey) => {
            countUse('add-weapon')
            edit(database.weapons.new(initialWeapon(key)))
          }}
        />
      </Suspense>
      <Suspense fallback={false}>
        <WeaponEditor weaponId={editing} footer onClose={() => edit('')} />
      </Suspense>

      <PageHeader
        title={t('ui:tabs.weapons')}
        count={weapons.length}
        actions={
          <Button sx={giCtaSx} startIcon={<AddIcon />} onClick={onAdd}>
            {t('header.add')}
          </Button>
        }
      />
      {weapons.length > 0 && (
        <ListToolbar
          shown={weaponIds.length}
          total={weapons.length}
          onReset={filtersOn.any || searchTerm ? reset : undefined}
          filters={{
            title: t('filters.title'),
            active: filtersOn.panel,
            storageKey: 'weaponPage_moreFilters',
            children: <WeaponFilters weaponIds={weaponIds} />,
          }}
          end={
            <>
              <SortByButton
                sortKeys={sortKeys}
                value={sortType}
                onChange={(sortType) =>
                  database.displayWeapon.set({ sortType })
                }
                ascending={ascending}
                onChangeAsc={(ascending) =>
                  database.displayWeapon.set({ ascending })
                }
              />
              <WeaponBulkActions weaponIds={weaponIds} />
            </>
          }
        >
          <SearchField
            autoFocus
            value={searchTerm}
            onChange={setSearchTerm}
            label={t('toolbar.search', 'Search weapons')}
          />
          <WeaponToggle
            value={weaponType}
            onChange={(weaponType) =>
              database.displayWeapon.set({ weaponType })
            }
          />
        </ListToolbar>
      )}
      {!weaponIds.length && (
        <WeaponListEmpty
          total={weapons.length}
          onAdd={onAdd}
          onClearFilters={reset}
        />
      )}
      <VirtualGrid
        ids={weaponIds}
        minWidth={GEAR_CARD_WIDTH}
        rowHeight={WEAPON_CARD_HEIGHT}
        fillsPage
      >
        {card}
      </VirtualGrid>
    </Box>
  )
}
