import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { useOpenedOnce } from '@genshin-optimizer/common/react-util'
import {
  ListToolbar,
  NoMatches,
  SearchField,
  SortByButton,
  VirtualGrid,
} from '@genshin-optimizer/common/ui'
import {
  catTotal,
  filterFunction,
  sortFunction,
} from '@genshin-optimizer/common/util'
import { imgAssets } from '@genshin-optimizer/gi/assets'
import type {
  RarityKey,
  WeaponKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import { allRarityKeys } from '@genshin-optimizer/gi/consts'
import { initialWeapon, type WeaponSortKey } from '@genshin-optimizer/gi/db'
import { useDatabase, useTeammateGear } from '@genshin-optimizer/gi/db-ui'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import { countUse } from '@genshin-optimizer/gi/usage'
import AddIcon from '@mui/icons-material/Add'
import { Button } from '@mui/material'
import {
  Suspense,
  useCallback,
  useDeferredValue,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  weaponFilterConfigs,
  weaponSortConfigs,
  weaponSortMap,
} from '../../util'
import { CompareBuildWrapper } from '../build/CompareBuildWrapper'
import { GEAR_CARD_WIDTH, WEAPON_CARD_HEIGHT } from '../gear/GearCard'
import { NowTag, SwapChoice, SwapDialog } from '../gear/SwapDialog'
import { WeaponRarityToggle } from '../toggles'
import { WeaponCard } from './WeaponCard'
import { WeaponEditor } from './WeaponEditor'
import { WeaponSelectionModal } from './WeaponSelectionModal'

type WeaponSwapModalProps = {
  weaponId: string
  onChangeId: (id: string) => void
  weaponTypeKey: WeaponTypeKey
  show: boolean
  onClose: () => void
}
/**
 * Mounted on first open: closed, it would still sort the weapon inventory, and its weapon editor work
 * out the team's stats, each time the build around it renders.
 */
export function WeaponSwapModal(props: WeaponSwapModalProps) {
  return useOpenedOnce(props.show) ? (
    <WeaponSwapModalContent {...props} />
  ) : null
}
function WeaponSwapModalContent({
  weaponId,
  onChangeId,
  weaponTypeKey,
  show,
  onClose,
}: WeaponSwapModalProps) {
  const { t } = useTranslation([
    'page_character',
    'page_weapon',
    'weaponNames_gen',
  ])
  const database = useDatabase()
  const teammates = useTeammateGear()
  const [adding, setAdding] = useState(false)

  const [editWeaponId, setEditWeaponId] = useState('')
  // weapon picked for equipping: opens the compare/equip confirmation
  const [swapWeaponId, setSwapWeaponId] = useState('')
  // A weapon created from this dialog is meant for this character: once its editor closes,
  // go straight to the equip confirmation instead of making the user find it in the list.
  const [createdWeaponId, setCreatedWeaponId] = useState('')
  const newWeapon = useCallback(
    (weaponKey: WeaponKey) => {
      const id = database.weapons.new(initialWeapon(weaponKey))
      countUse('add-weapon')
      setEditWeaponId(id)
      setCreatedWeaponId(id)
    },
    [database]
  )
  const resetEditWeapon = useCallback(() => {
    if (createdWeaponId && database.weapons.get(createdWeaponId))
      setSwapWeaponId(createdWeaponId)
    setCreatedWeaponId('')
    setEditWeaponId('')
  }, [createdWeaponId, database])

  const [rarity, setRarity] = useState<RarityKey[]>([...allRarityKeys])
  const [searchTerm, setSearchTerm] = useState('')
  const deferredSearchTerm = useDeferredValue(searchTerm)
  const [sortType, setSortType] = useState<WeaponSortKey>('level')
  const [ascending, setAscending] = useState(false)

  const allWeapons = useDataManagerValues(database.weapons)
  const typeWeapons = useMemo(
    () =>
      allWeapons.filter(
        ({ key }) => getWeaponStat(key).weaponType === weaponTypeKey
      ),
    [allWeapons, weaponTypeKey]
  )
  const weaponIds = useMemo(() => {
    const ids = typeWeapons
      .filter(
        filterFunction(
          { rarity, name: deferredSearchTerm },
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
      .map((weapon) => weapon.id)
      .filter((id) => id !== weaponId)
    // the present one first, whatever the filters
    return database.weapons.get(weaponId) ? [weaponId, ...ids] : ids
  }, [
    typeWeapons,
    rarity,
    deferredSearchTerm,
    sortType,
    ascending,
    weaponId,
    database.weapons,
  ])
  const rarityTotals = useMemo(() => {
    const shown = new Set(weaponIds)
    return catTotal(allRarityKeys, (ct) =>
      typeWeapons.forEach(({ id, key }) => {
        const count = ct[getWeaponStat(key).rarity]
        count.total++
        if (shown.has(id)) count.current++
      })
    )
  }, [typeWeapons, weaponIds])

  const card = useCallback(
    (id: string) => (
      <SwapChoice current={id === weaponId} teammate={teammates.get(id)}>
        <WeaponCard
          weaponId={id}
          onClick={id === weaponId ? undefined : setSwapWeaponId}
          tag={id === weaponId && <NowTag />}
        />
      </SwapChoice>
    ),
    [weaponId, teammates]
  )
  const reset = () => {
    setSearchTerm('')
    setRarity([...allRarityKeys])
  }

  return (
    <>
      <Suspense fallback={false}>
        <WeaponSelectionModal
          show={adding}
          onHide={() => setAdding(false)}
          onSelect={newWeapon}
          weaponTypeFilter={weaponTypeKey}
        />
        <WeaponEditor
          weaponId={editWeaponId}
          footer
          onClose={resetEditWeapon}
        />
        <CompareBuildWrapper
          weaponId={swapWeaponId}
          onHide={() => setSwapWeaponId('')}
          onEquip={() => {
            if (!swapWeaponId) return
            onChangeId(swapWeaponId)
            setSwapWeaponId('')
            onClose()
          }}
        />
      </Suspense>
      <SwapDialog
        open={show}
        onClose={onClose}
        icon={imgAssets.weaponTypes[weaponTypeKey]}
        title={t('tabEquip.swapWeapon')}
        actions={
          <Button
            variant="outlined"
            color="inherit"
            size="small"
            startIcon={<AddIcon />}
            onClick={() => setAdding(true)}
          >
            {t('page_weapon:addWeapon')}
          </Button>
        }
      >
        <ListToolbar
          shown={weaponIds.length}
          total={typeWeapons.length}
          onReset={
            searchTerm || rarity.length < allRarityKeys.length
              ? reset
              : undefined
          }
          end={
            <SortByButton
              sortKeys={Object.keys(weaponSortMap) as WeaponSortKey[]}
              value={sortType}
              onChange={setSortType}
              ascending={ascending}
              onChangeAsc={setAscending}
            />
          }
        >
          <SearchField
            autoFocus
            value={searchTerm}
            onChange={setSearchTerm}
            label={t('page_weapon:toolbar.search', 'Search weapons')}
          />
          <WeaponRarityToggle
            value={rarity}
            onChange={setRarity}
            totals={rarityTotals}
          />
        </ListToolbar>
        {!weaponIds.length && (
          <NoMatches
            title={t('page_weapon:empty.noMatches', 'No matching weapons')}
            onClear={reset}
          />
        )}
        <VirtualGrid
          ids={weaponIds}
          minWidth={GEAR_CARD_WIDTH}
          rowHeight={WEAPON_CARD_HEIGHT}
        >
          {card}
        </VirtualGrid>
      </SwapDialog>
    </>
  )
}
