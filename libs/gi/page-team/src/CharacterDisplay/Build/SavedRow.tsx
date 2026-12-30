import { useBoolState } from '@genshin-optimizer/common/react-util'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import {
  CharacterContext,
  TeamCharacterContext,
  useBuild,
  useDatabase,
} from '@genshin-optimizer/gi/db-ui'
import { EquipBuildModal, useBuildDelete } from '@genshin-optimizer/gi/ui'
import CheckroomIcon from '@mui/icons-material/Checkroom'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import EditRoundedIcon from '@mui/icons-material/EditRounded'
import ScienceIcon from '@mui/icons-material/Science'
import { Box, Button, Tooltip } from '@mui/material'
import { memo, useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildGear } from '../BuildGear'
import { useOpenTheorycraft } from '../Tabs/TabUpgradeOpt/ImproveSections'
import { useSaveBuild } from '../useSaveBuild'
import { NameEditor, RowAction } from './BuildRow'
import { RatedBuildRow } from './RatedBuildRow'

/** A saved build of the character's own artifacts and weapon */
export const SavedRow = memo(function SavedRow({
  buildId,
  facts,
  active,
  onUse,
  onOpened,
  editing,
  setEditing,
}: {
  buildId: string
  facts: readonly string[]
  active: boolean
  onUse: () => void
  /** A copy of it was opened in Theorycraft */
  onOpened: () => void
  /** Its name is being changed */
  editing: boolean
  setEditing: (editing: boolean) => void
}) {
  const { t } = useTranslation(['page_team', 'build'])
  const database = useDatabase()
  const {
    teamId,
    teamCharId,
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  const {
    character: { equippedWeapon, equippedArtifacts },
  } = useContext(CharacterContext)
  const build = useBuild(buildId)
  const { request: requestDelete, dialog: deleteDialog } = useBuildDelete()
  const [equipping, onEquipping, onEquipped] = useBoolState()
  const save = useSaveBuild()
  const theorycraft = useOpenTheorycraft()
  if (!build) return null
  const { name, description, weaponId, artifactIds } = build
  const worn =
    weaponId === equippedWeapon &&
    allArtifactSlotKeys.every(
      (slotKey) =>
        (artifactIds[slotKey] || '') === (equippedArtifacts[slotKey] || '')
    )
  const equip = () => {
    const location = charKeyToLocCharKey(characterKey)
    for (const slotKey of allArtifactSlotKeys) {
      const id = artifactIds[slotKey]
      const old = equippedArtifacts[slotKey]
      if (id) database.arts.set(id, { location })
      else if (old && database.arts.get(old))
        database.arts.set(old, { location: '' })
    }
    if (weaponId) database.weapons.set(weaponId, { location })
  }
  return (
    <RatedBuildRow
      teamId={teamId}
      characterKey={characterKey}
      weaponId={weaponId}
      artifactIds={artifactIds}
      kind="saved"
      name={name}
      description={description}
      facts={facts}
      active={active}
      onUse={onUse}
      editor={
        editing && (
          <NameEditor
            name={name}
            description={description}
            onChange={(change) => database.builds.set(buildId, change)}
            onDone={() => setEditing(false)}
          />
        )
      }
      actions={
        <>
          <RowAction
            label={t('buildList.rename', 'Name and description')}
            icon={<EditRoundedIcon />}
            onClick={() => setEditing(!editing)}
          />
          <RowAction
            label={t('buildList.theorycraft', 'Theorycraft a copy')}
            icon={<ScienceIcon />}
            onClick={() => {
              theorycraft(
                database.buildTcs.newFromBuild(
                  characterKey,
                  database.weapons.get(weaponId),
                  Object.values(artifactIds).map((id) => database.arts.get(id)),
                  teamCharId
                ),
                t('build:buildRealCard.copy.nameTc', { name })
              )
              onOpened()
            }}
          />
          <RowAction
            label={t('buildList.duplicate', 'Duplicate')}
            icon={<ContentCopyRoundedIcon />}
            onClick={() =>
              save({
                name: t('build:buildRealCard.copy.nameReal', { name }),
                description,
                artifactIds: { ...artifactIds },
                weaponId,
              })
            }
          />
          <RowAction
            danger
            label={t('buildList.delete', 'Delete')}
            icon={<DeleteOutlineIcon />}
            onClick={() => requestDelete({ kind: 'build', id: buildId }, name)}
          />
          <Tooltip
            arrow
            describeChild
            title={
              worn
                ? t('buildList.worn', 'The character wears it already')
                : weaponId
                  ? ''
                  : t('buildList.noWeapon', 'Give it a weapon first')
            }
          >
            <Box component="span" sx={{ ml: { xs: 'auto', sm: 0.5 } }}>
              <Button
                size="small"
                variant="outlined"
                color="inherit"
                startIcon={<CheckroomIcon />}
                disabled={worn || !weaponId}
                onClick={onEquipping}
              >
                {t('equipBuilds.member', 'Equip')}
              </Button>
            </Box>
          </Tooltip>
        </>
      }
    >
      <BuildGear
        buildId={buildId}
        weaponId={weaponId}
        artifactIds={artifactIds}
      />
      {deleteDialog}
      {equipping && (
        <EquipBuildModal
          show
          currentWeaponId={equippedWeapon}
          currentArtifactIds={equippedArtifacts}
          newWeaponId={weaponId}
          newArtifactIds={artifactIds}
          onEquip={equip}
          onHide={onEquipped}
        />
      )}
    </RatedBuildRow>
  )
})
