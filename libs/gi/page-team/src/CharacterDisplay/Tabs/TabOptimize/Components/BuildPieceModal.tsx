import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import { toggleArr } from '@genshin-optimizer/common/util'
import type { ArtifactSlotKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { ArtSetExclusionKey } from '@genshin-optimizer/gi/db'
import { allArtifactSetExclusionKeys } from '@genshin-optimizer/gi/db'
import {
  TeamCharacterContext,
  useArtifact,
  useDatabase,
  useDBMeta,
  useOptConfig,
} from '@genshin-optimizer/gi/db-ui'
import {
  ArtifactCard,
  ArtifactEditor,
  CharacterName,
  SetInclusionButton,
  useDeleteGear,
  WeaponCard,
} from '@genshin-optimizer/gi/ui'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import {
  Box,
  FormControlLabel,
  IconButton,
  Switch,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { Suspense, useContext, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type } from '../../../../TeamOptimize/ui'

/**
 * An artifact of a generated build beside the one worn now: to edit or lock, and to leave out of
 * the next search (it, or all of its wearer's gear)
 */
export function ArtifactPieceModal({
  id,
  currentId,
  slotKey,
  mainStatAssumptionLevel,
  onClose,
}: {
  id: string
  /** The open build's piece in the slot */
  currentId: string | undefined
  slotKey: ArtifactSlotKey
  mainStatAssumptionLevel: number
  onClose: () => void
}) {
  const { t } = useTranslation(['page_character_optimize', 'artifact'])
  const database = useDatabase()
  const {
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  const art = useArtifact(id)
  const current = useArtifact(currentId)
  const deleteGear = useDeleteGear()
  const [editing, setEditing] = useState<string>()
  const card = (artifactId: string) => (
    <ArtifactCard
      artifactId={artifactId}
      onDelete={() => deleteGear({ artifactIds: [artifactId] })}
      mainStatAssumptionLevel={mainStatAssumptionLevel}
      onClick={() => setEditing(artifactId)}
      onLockToggle={() =>
        database.arts.set(artifactId, ({ lock }) => ({ lock: !lock }))
      }
    />
  )
  const wearer = art?.location
  return (
    <PieceModal
      title={t(`artifact:slotName.${slotKey}`)}
      onClose={onClose}
      current={
        currentId !== id &&
        current && (
          <>
            {card(currentId!)}
            <UseArtifact id={currentId!} />
          </>
        )
      }
    >
      <Suspense fallback={null}>
        <ArtifactEditor
          artifactIdToEdit={editing}
          cancelEdit={() => setEditing(undefined)}
          disableSet
          fixedSlotKey={slotKey}
        />
      </Suspense>
      {art && (
        <>
          {card(id)}
          <UseArtifact id={id} />
          {wearer && wearer !== charKeyToLocCharKey(characterKey) && (
            <UseGearOf location={wearer} />
          )}
          {allArtifactSetExclusionKeys.includes(
            art.setKey as ArtSetExclusionKey
          ) && <SetInclusionButton setKey={art.setKey as ArtSetExclusionKey} />}
        </>
      )}
    </PieceModal>
  )
}

/** A generated build's weapon beside the one used now */
export function WeaponPieceModal({
  id,
  currentId,
  onClose,
}: {
  id: string
  currentId: string | undefined
  onClose: () => void
}) {
  const { t } = useTranslation('page_character_optimize')
  const database = useDatabase()
  const deleteGear = useDeleteGear()
  const card = (weaponId: string) => (
    <WeaponCard
      weaponId={weaponId}
      onDelete={(id) => deleteGear({ weaponIds: [id] })}
    />
  )
  return (
    <PieceModal
      title={t('buildResult.weapon', 'Weapon')}
      onClose={onClose}
      current={
        currentId !== id && database.weapons.get(currentId) && card(currentId!)
      }
    >
      {card(id)}
    </PieceModal>
  )
}

/** The worn piece (`current`, when it is another one) beside the build's */
function PieceModal({
  title,
  current,
  children,
  onClose,
}: {
  title: string
  current: ReactNode
  children: ReactNode
  onClose: () => void
}) {
  const { t } = useTranslation('page_character_optimize')
  const titleId = useId()
  const column = (label: string, content: ReactNode) => (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
      {current && <Typography sx={type.label}>{label}</Typography>}
      {content}
    </Box>
  )
  return (
    <ModalWrapper
      open
      onClose={onClose}
      containerProps={{ maxWidth: current ? 'md' : 'xs' }}
      aria-labelledby={titleId}
    >
      <CardThemed>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            px: 2,
            pt: 1.25,
          }}
        >
          <Typography id={titleId} component="h2" sx={type.title}>
            {title}
          </Typography>
          <IconButton
            onClick={onClose}
            aria-label={t('buildResult.close', 'Close')}
            sx={{ mr: -1 }}
          >
            <CloseRoundedIcon />
          </IconButton>
        </Box>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: current
              ? { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }
              : 'minmax(0, 1fr)',
            gap: 2,
            p: 2,
            pt: 1,
            alignItems: 'start',
          }}
        >
          {current && column(t('buildResult.now', 'Now'), current)}
          {column(t('buildResult.inBuild', 'In this build'), children)}
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

function UseSwitch({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: () => void
  children: ReactNode
}) {
  return (
    <FormControlLabel
      control={<Switch size="small" checked={checked} onChange={onChange} />}
      label={children}
      sx={{
        m: 0,
        gap: 1,
        minHeight: 32,
        '& .MuiFormControlLabel-label': { fontSize: 13.5 },
      }}
    />
  )
}

function UseArtifact({ id }: { id: string }) {
  const { t } = useTranslation('page_character_optimize')
  const database = useDatabase()
  const {
    teamChar: { optConfigId },
  } = useContext(TeamCharacterContext)
  const artExclusion = useOptConfig(optConfigId)?.artExclusion ?? []
  if (!optConfigId) return null
  return (
    <UseSwitch
      checked={!artExclusion.includes(id)}
      onChange={() =>
        database.optConfigs.set(optConfigId, {
          artExclusion: toggleArr([...artExclusion], id),
        })
      }
    >
      {t('buildResult.useArtifact', 'Use this artifact in searches')}
    </UseSwitch>
  )
}

function UseGearOf({
  location,
}: {
  location: Parameters<
    ReturnType<typeof useDatabase>['chars']['LocationToCharacterKey']
  >[0]
}) {
  const { t } = useTranslation('page_character_optimize')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const {
    teamChar: { optConfigId },
  } = useContext(TeamCharacterContext)
  const excluded = useOptConfig(optConfigId)?.excludedLocations ?? []
  if (!optConfigId) return null
  return (
    <UseSwitch
      checked={!excluded.includes(location)}
      onChange={() =>
        database.optConfigs.set(optConfigId, {
          excludedLocations: toggleArr([...excluded], location),
        })
      }
    >
      {t('buildResult.useGearOf', 'Take gear from')}{' '}
      <strong>
        <CharacterName
          characterKey={database.chars.LocationToCharacterKey(location)}
          gender={gender}
        />
      </strong>
    </UseSwitch>
  )
}
