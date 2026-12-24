import type {
  ArtifactSlotKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded'
import { Box } from '@mui/material'
import { Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArtifactCard, ArtifactEditor } from '../artifact'
import { ArtifactSwapModal } from '../artifact/ArtifactSwapModal'
import { ARTIFACT_CARD_HEIGHT, GEAR_CARD_WIDTH } from '../gear/GearCard'
import { EmptyGearFace } from '../gear/GearFace'
import { WeaponCard } from '../weapon/WeaponCard'
import { WeaponEditor } from '../weapon/WeaponEditor'
import { WeaponSwapModal } from '../weapon/WeaponSwapModal'

/** What a character wears, as the cards of the lists: a click edits a piece, or gives another one */
export function EquippedGrid({
  weaponTypeKey,
  weaponId,
  artifactIds,
  setWeapon,
  setArtifact,
}: {
  weaponTypeKey: WeaponTypeKey
  weaponId: string
  artifactIds: Record<ArtifactSlotKey, string>
  setWeapon: (id: string) => void
  setArtifact: (slotKey: ArtifactSlotKey, id: string | null) => void
}) {
  const { t } = useTranslation('page_character')
  const database = useDatabase()
  const [editing, setEditing] = useState('')
  const [swapping, setSwapping] = useState<ArtifactSlotKey | 'weapon'>()
  const change = (slot: ArtifactSlotKey | 'weapon', label: string) => (
    <button
      type="button"
      className="g-btn"
      data-text=""
      title={label}
      style={{ marginRight: 'auto' }}
      onClick={() => setSwapping(slot)}
    >
      <SwapHorizRoundedIcon />
      {t('tabEquip.change', 'Change')}
    </button>
  )
  return (
    <>
      <Suspense fallback={null}>
        <WeaponEditor
          weaponId={database.weapons.get(editing) ? editing : ''}
          footer
          onClose={() => setEditing('')}
        />
        <ArtifactEditor
          artifactIdToEdit={database.arts.get(editing) ? editing : undefined}
          cancelEdit={() => setEditing('')}
        />
        {swapping === 'weapon' ? (
          <WeaponSwapModal
            show
            weaponId={weaponId}
            weaponTypeKey={weaponTypeKey}
            onChangeId={setWeapon}
            onClose={() => setSwapping(undefined)}
          />
        ) : (
          swapping && (
            <ArtifactSwapModal
              show
              artId={artifactIds[swapping]}
              slotKey={swapping}
              onChangeId={(id) => setArtifact(swapping, id)}
              onClose={() => setSwapping(undefined)}
            />
          )
        )}
      </Suspense>
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${GEAR_CARD_WIDTH}px), 1fr))`,
          gridAutoRows: ARTIFACT_CARD_HEIGHT,
        }}
      >
        {weaponId ? (
          <WeaponCard
            weaponId={weaponId}
            onClick={setEditing}
            canLock
            passive
            lead={change('weapon', t('tabEquip.swapWeapon'))}
          />
        ) : (
          <EmptyGearFace
            weaponTypeKey={weaponTypeKey}
            onClick={() => setSwapping('weapon')}
          />
        )}
        {allArtifactSlotKeys.map((slotKey) => {
          const id = artifactIds[slotKey]
          return id ? (
            <ArtifactCard
              key={slotKey}
              artifactId={id}
              onClick={() => setEditing(id)}
              onLockToggle={() =>
                database.arts.set(id, ({ lock }) => ({ lock: !lock }))
              }
              lead={change(slotKey, t('tabEquip.swapArt'))}
            />
          ) : (
            <EmptyGearFace
              key={slotKey}
              slotKey={slotKey}
              onClick={() => setSwapping(slotKey)}
            />
          )
        })}
      </Box>
    </>
  )
}
