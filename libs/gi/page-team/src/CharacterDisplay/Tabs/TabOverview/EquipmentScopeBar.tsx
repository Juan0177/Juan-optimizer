import { useBoolState } from '@genshin-optimizer/common/react-util'
import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import {
  CharacterContext,
  TeamCharacterContext,
  useBuild,
  useDatabase,
} from '@genshin-optimizer/gi/db-ui'
import { EquipBuildModal, showUndoToast } from '@genshin-optimizer/gi/ui'
import BookmarkAddOutlinedIcon from '@mui/icons-material/BookmarkAddOutlined'
import CheckroomIcon from '@mui/icons-material/Checkroom'
import { alpha, Box, Button, Typography } from '@mui/material'
import { useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildKindIcon, buildKindColor } from '../../../BuildSwitcher'
import { uniqueName } from '../../../buildNames'

/**
 * What the equipment below changes: the character's equipped build (pieces move between
 * characters) or a saved build (nothing moves), with the build's way to the other side.
 */
export function EquipmentScopeBar() {
  const { t } = useTranslation(['page_team', 'build'])
  const database = useDatabase()
  const {
    teamId,
    teamCharId,
    loadoutDatum: { buildType, buildId },
  } = useContext(TeamCharacterContext)
  const {
    character: { key: characterKey, equippedArtifacts, equippedWeapon },
  } = useContext(CharacterContext)
  const build = useBuild(buildType === 'real' ? buildId : '')
  const [equipOpen, onEquipOpen, onEquipClose] = useBoolState()
  const otherTeams = useMemo(
    () =>
      build
        ? database.teams.entries.filter(
            ([id, team]) =>
              id !== teamId &&
              team.loadoutData.some(
                (d) => d?.buildType === 'real' && d.buildId === buildId
              )
          ).length
        : 0,
    [database, build, buildId, teamId]
  )
  const saved = !!build
  const traveler = charKeyToLocCharKey(characterKey) === 'Traveler'
  const kind = saved ? 'saved' : 'equipped'

  const snapshot = () => {
    const id = database.builds.new({
      characterKey,
      name: uniqueName(
        database.builds.forCharacter(characterKey).map((b) => b.name),
        t('build:buildEqCard.copy.nameReal', 'Duplicate of Equipped')
      ),
      artifactIds: { ...equippedArtifacts },
      weaponId: equippedWeapon,
      srcTeamCharId: teamCharId,
      srcTeamId: teamId,
    })
    if (!id) return
    showUndoToast({
      message: t('scope.snapshotDone', {
        defaultValue: 'Saved as “{{name}}”',
        name: database.builds.get(id)?.name ?? '',
      }),
      detail: t('scope.snapshotDetail', 'Find it under Saved builds'),
      undo: () => database.builds.remove(id),
    })
  }
  const equip = () => {
    if (!build) return
    const location = charKeyToLocCharKey(characterKey)
    for (const [slotKey, id] of Object.entries(build.artifactIds)) {
      if (id) database.arts.set(id, { location })
      else {
        const old = equippedArtifacts[slotKey as keyof typeof equippedArtifacts]
        if (old && database.arts.get(old))
          database.arts.set(old, { location: '' })
      }
    }
    if (build.weaponId) database.weapons.set(build.weaponId, { location })
  }

  return (
    <Box
      sx={(theme) => ({
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 1,
        px: 1.5,
        py: 0.75,
        mb: 1,
        minHeight: 44,
        borderRadius: 2,
        border: `1px solid ${alpha(buildKindColor[kind], 0.35)}`,
        bgcolor: alpha(buildKindColor[kind], 0.06),
        color: theme.palette.text.primary,
      })}
    >
      <BuildKindIcon kind={kind} sx={{ fontSize: 20 }} />
      <Typography
        sx={{ fontSize: 14, fontWeight: 600, minWidth: 0, flex: '1 1 220px' }}
      >
        {saved
          ? t('scope.saved', {
              defaultValue: 'Editing the saved build “{{name}}”',
              name: build.name,
            })
          : t('scope.equipped', 'Editing the equipped build')}{' '}
        <InfoTooltipInline
          title={
            saved
              ? t(
                  'scope.savedTip',
                  'A change here changes this saved build only: no piece moves between characters.'
                )
              : traveler
                ? t(
                    'scope.equippedTravelerTip',
                    'A change here equips the piece, taking it from whoever has it equipped now. Every Traveler element shares this build.'
                  )
                : t(
                    'scope.equippedTip',
                    'A change here equips the piece, taking it from whoever has it equipped now.'
                  )
          }
        />
        {saved && otherTeams > 0 && (
          <Box
            component="span"
            sx={{
              ml: 1,
              fontSize: 12.5,
              fontWeight: 500,
              color: 'warning.light',
              whiteSpace: 'nowrap',
            }}
          >
            {t('scope.otherTeams', {
              defaultValue_one: 'Also used by {{count}} other team',
              defaultValue_other: 'Also used by {{count}} other teams',
              count: otherTeams,
            })}
          </Box>
        )}
      </Typography>
      {saved ? (
        <>
          <Button
            size="small"
            color="inherit"
            startIcon={<CheckroomIcon />}
            onClick={onEquipOpen}
            disabled={!build.weaponId}
          >
            {t('scope.equip', 'Equip this build')}
          </Button>
          <EquipBuildModal
            currentName={t('build:buildRealCard.copy.equipped', 'Equipped')}
            currentWeaponId={equippedWeapon}
            currentArtifactIds={equippedArtifacts}
            newWeaponId={build.weaponId}
            newArtifactIds={build.artifactIds}
            show={equipOpen}
            onEquip={equip}
            onHide={onEquipClose}
          />
        </>
      ) : (
        <Button
          size="small"
          color="inherit"
          startIcon={<BookmarkAddOutlinedIcon />}
          onClick={snapshot}
        >
          {t('scope.snapshot', 'Save as a build')}
        </Button>
      )}
    </Box>
  )
}
