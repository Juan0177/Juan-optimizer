import { useOpenedOnce } from '@genshin-optimizer/common/react-util'
import {
  ListToolbar,
  NoMatches,
  SearchField,
  VirtualGrid,
} from '@genshin-optimizer/common/ui'
import { imgAssets } from '@genshin-optimizer/gi/assets'
import type {
  RarityKey,
  WeaponKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import {
  allRarityKeys,
  allWeaponKeys,
  allWeaponTypeKeys,
} from '@genshin-optimizer/gi/consts'
import { getWeaponStat } from '@genshin-optimizer/gi/stats'
import { useCallback, useDeferredValue, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PICK_TILE_HEIGHT } from '../gear/PickTile'
import { SwapDialog } from '../gear/SwapDialog'
import { WeaponRarityToggle, WeaponToggle } from '../toggles'
import { WeaponTile } from './WeaponTile'

type WeaponSelectionModalProps = {
  show: boolean
  onHide: () => void
  onSelect: (weaponKey: WeaponKey) => void
  /** Only this type's */
  weaponTypeFilter?: WeaponTypeKey
}

/** Any weapon of the game, to add or to change to: found by name, with its stats at Lv. 90 */
export function WeaponSelectionModal(props: WeaponSelectionModalProps) {
  return useOpenedOnce(props.show) ? <Content {...props} /> : null
}

function Content({
  show,
  onHide,
  onSelect,
  weaponTypeFilter,
}: WeaponSelectionModalProps) {
  const { t } = useTranslation(['page_weapon', 'weaponNames_gen'])
  const [types, setTypes] = useState<WeaponTypeKey[]>([...allWeaponTypeKeys])
  const [rarity, setRarity] = useState<RarityKey[]>([...allRarityKeys])
  const [searchTerm, setSearchTerm] = useState('')
  const wanted = useDeferredValue(searchTerm).trim().toLowerCase()

  const known = useMemo(
    () =>
      allWeaponKeys
        .filter(
          (key) =>
            !weaponTypeFilter ||
            getWeaponStat(key).weaponType === weaponTypeFilter
        )
        .sort((a, b) => getWeaponStat(b).rarity - getWeaponStat(a).rarity),
    [weaponTypeFilter]
  )
  const shown = useMemo(
    () =>
      known.filter((key) => {
        const stat = getWeaponStat(key)
        return (
          rarity.includes(stat.rarity) &&
          (weaponTypeFilter || types.includes(stat.weaponType)) &&
          (!wanted ||
            t(`weaponNames_gen:${key}`).toLowerCase().includes(wanted))
        )
      }),
    [known, rarity, types, weaponTypeFilter, wanted, t]
  )
  const reset = () => {
    setSearchTerm('')
    setTypes([...allWeaponTypeKeys])
    setRarity([...allRarityKeys])
  }
  const narrowed =
    !!searchTerm ||
    rarity.length < allRarityKeys.length ||
    types.length < allWeaponTypeKeys.length

  const tile = useCallback(
    (key: string) => (
      <WeaponTile
        weaponKey={key as WeaponKey}
        onClick={() => {
          onHide()
          onSelect(key as WeaponKey)
        }}
      />
    ),
    [onHide, onSelect]
  )
  return (
    <SwapDialog
      open={show}
      onClose={onHide}
      icon={weaponTypeFilter && imgAssets.weaponTypes[weaponTypeFilter]}
      title={t('picker.title', 'Choose a weapon')}
    >
      <ListToolbar
        shown={shown.length}
        total={known.length}
        onReset={narrowed ? reset : undefined}
      >
        <SearchField
          autoFocus
          value={searchTerm}
          onChange={setSearchTerm}
          label={t('toolbar.search', 'Search weapons')}
        />
        {!weaponTypeFilter && (
          <WeaponToggle value={types} onChange={setTypes} />
        )}
        <WeaponRarityToggle value={rarity} onChange={setRarity} />
      </ListToolbar>
      {!shown.length && (
        <NoMatches
          title={t('empty.noMatches', 'No matching weapons')}
          onClear={reset}
        />
      )}
      <VirtualGrid
        ids={shown}
        minWidth={250}
        rowHeight={PICK_TILE_HEIGHT}
        gap={8}
      >
        {tile}
      </VirtualGrid>
    </SwapDialog>
  )
}
