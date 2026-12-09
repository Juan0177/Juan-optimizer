import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { useBoolState } from '@genshin-optimizer/common/react-util'
import { TextFieldLazy } from '@genshin-optimizer/common/ui'
import { artifactAsset, weaponAsset } from '@genshin-optimizer/gi/assets'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, BuildTc } from '@genshin-optimizer/gi/db'
import { CharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import BookmarkRoundedIcon from '@mui/icons-material/BookmarkRounded'
import CheckroomIcon from '@mui/icons-material/Checkroom'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DeleteForeverIcon from '@mui/icons-material/DeleteForever'
import EditIcon from '@mui/icons-material/Edit'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ScienceIcon from '@mui/icons-material/Science'
import {
  alpha,
  Box,
  ButtonBase,
  Collapse,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useContext, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildUses } from '../../../util'
import { useBuildDelete } from '../../build/BuildDeleteDialog'
import { EquipBuildModal } from '../../build/EquipBuildModal'

type SavedBuild = NonNullable<ReturnType<ArtCharDatabase['builds']['get']>>

/**
 * The character's saved builds, of its own gear and theorycraft ones (rolls, Direct stats,
 * imported, KQM), to look over, rename, equip, copy or delete without opening a team
 */
export function CharacterBuilds() {
  const { t } = useTranslation('page_character')
  const database = useDatabase()
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const builds = useDataManagerValues(database.builds)
  const buildTcs = useDataManagerValues(database.buildTcs)
  const teams = useDataManagerValues(database.teams)
  const [open, setOpen] = useState(false)
  const { request, dialog } = useBuildDelete()
  const saved = useMemo(
    () => (builds ? database.builds.entriesForCharacter(characterKey) : []),
    [database, builds, characterKey]
  )
  const tcBuilds = useMemo(
    () => (buildTcs ? database.buildTcs.entriesForCharacter(characterKey) : []),
    [database, buildTcs, characterKey]
  )
  const count = saved.length + tcBuilds.length
  const uses = useMemo(
    () =>
      Object.fromEntries(
        teams
          ? [
              ...saved.map(([id]) => [
                `build:${id}`,
                new Set(
                  buildUses(database, { kind: 'build', id }).map(
                    (u) => u.teamId
                  )
                ).size,
              ]),
              ...tcBuilds.map(([id]) => [
                `buildTc:${id}`,
                new Set(
                  buildUses(database, { kind: 'buildTc', id }).map(
                    (u) => u.teamId
                  )
                ).size,
              ]),
            ]
          : []
      ),
    [database, saved, tcBuilds, teams]
  )
  if (!count) return null
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      {dialog}
      <ButtonBase
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        sx={{
          justifyContent: 'flex-start',
          gap: 1,
          py: 0.5,
          borderRadius: 1,
          textAlign: 'left',
        }}
      >
        <Typography variant="h6" component="h3">
          {t('charContentModal.savedBuilds', {
            defaultValue: 'Saved builds ({{count}})',
            count,
          })}
        </Typography>
        <ExpandMoreIcon
          sx={{
            ml: 'auto',
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 140ms ease',
          }}
        />
      </ButtonBase>
      <Collapse in={open} unmountOnExit>
        <Box
          sx={(theme) => ({
            display: 'grid',
            borderRadius: 2,
            border: `1px solid ${alpha(theme.palette.text.primary, 0.12)}`,
            overflow: 'hidden',
            '& > * + *': {
              borderTop: `1px solid ${alpha(theme.palette.text.primary, 0.08)}`,
            },
          })}
        >
          {saved.map(([id, build]) => (
            <SavedRow
              key={id}
              id={id}
              build={build}
              teams={uses[`build:${id}`] ?? 0}
              onDelete={() => request({ kind: 'build', id }, build.name)}
            />
          ))}
          {tcBuilds.map(([id, buildTc]) => (
            <TcRow
              key={id}
              id={id}
              buildTc={buildTc}
              teams={uses[`buildTc:${id}`] ?? 0}
              onDelete={() => request({ kind: 'buildTc', id }, buildTc.name)}
            />
          ))}
        </Box>
      </Collapse>
    </Box>
  )
}

function Row({
  icon,
  name,
  onRename,
  meta,
  actions,
}: {
  icon: ReactNode
  name: string
  onRename: (name: string) => void
  meta: ReactNode
  actions: ReactNode
}) {
  const { t } = useTranslation('page_character')
  const [editing, onEdit, onEditDone] = useBoolState()
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 1.25,
        py: 0.75,
        minHeight: 48,
        flexWrap: 'wrap',
      }}
    >
      {icon}
      <Box sx={{ flex: '1 1 160px', minWidth: 0, display: 'grid', gap: 0.25 }}>
        {editing ? (
          <TextFieldLazy
            size="small"
            autoFocus
            value={name}
            onChange={(next) => {
              if (next.trim()) onRename(next.trim())
              onEditDone()
            }}
          />
        ) : (
          <Typography noWrap sx={{ fontSize: 14, fontWeight: 600 }}>
            {name}
          </Typography>
        )}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            flexWrap: 'wrap',
            fontSize: 12,
            color: 'text.secondary',
          }}
        >
          {meta}
        </Box>
      </Box>
      <Box sx={{ display: 'flex', gap: 0.25 }}>
        <Tooltip title={t('charContentModal.rename', 'Rename')}>
          <IconButton
            size="small"
            onClick={onEdit}
            aria-label={t('charContentModal.rename', 'Rename')}
          >
            <EditIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        {actions}
      </Box>
    </Box>
  )
}

function TeamsMeta({ teams }: { teams: number }) {
  const { t } = useTranslation('page_character')
  return teams ? (
    <span>
      {t('charContentModal.buildTeams', {
        defaultValue_one: 'In use by {{count}} team',
        defaultValue_other: 'In use by {{count}} teams',
        count: teams,
      })}
    </span>
  ) : (
    <span>{t('charContentModal.buildNoTeams', 'No team uses it')}</span>
  )
}

function SetIcons({
  sets,
}: {
  sets: { setKey: ArtifactSetKey; count: number }[]
}) {
  return (
    <>
      {sets.map(({ setKey, count }) => (
        <Box
          key={setKey}
          component="span"
          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}
        >
          <Box
            component="img"
            src={artifactAsset(setKey, 'flower')}
            alt=""
            sx={{ width: 18, height: 18 }}
          />
          {count}
        </Box>
      ))}
    </>
  )
}

function SavedRow({
  id,
  build,
  teams,
  onDelete,
}: {
  id: string
  build: SavedBuild
  teams: number
  onDelete: () => void
}) {
  const { t } = useTranslation(['page_character', 'build'])
  const database = useDatabase()
  const {
    character: { key: characterKey, equippedArtifacts, equippedWeapon },
  } = useContext(CharacterContext)
  const [equipOpen, onEquipOpen, onEquipClose] = useBoolState()
  const weapon = database.weapons.get(build.weaponId)
  const sets = useMemo(() => {
    const counts = new Map<ArtifactSetKey, number>()
    for (const slotKey of allArtifactSlotKeys) {
      const setKey = database.arts.get(build.artifactIds[slotKey])?.setKey
      if (setKey) counts.set(setKey, (counts.get(setKey) ?? 0) + 1)
    }
    return [...counts]
      .filter(([, count]) => count >= 2)
      .map(([setKey, count]) => ({ setKey, count: count >= 4 ? 4 : 2 }))
  }, [database, build])
  const equip = () => {
    const location = charKeyToLocCharKey(characterKey)
    for (const slotKey of allArtifactSlotKeys) {
      const artId = build.artifactIds[slotKey]
      if (artId) database.arts.set(artId, { location })
      else {
        const old = equippedArtifacts[slotKey]
        if (old && database.arts.get(old))
          database.arts.set(old, { location: '' })
      }
    }
    if (build.weaponId) database.weapons.set(build.weaponId, { location })
  }
  return (
    <>
      <Row
        icon={<BookmarkRoundedIcon sx={{ color: '#7fb0ea' }} />}
        name={build.name}
        onRename={(name) => database.builds.set(id, { name })}
        meta={
          <>
            {weapon && (
              <Box
                component="img"
                src={weaponAsset(weapon.key, weapon.ascension >= 2)}
                alt=""
                sx={{ width: 18, height: 18 }}
              />
            )}
            <SetIcons sets={sets} />
            <TeamsMeta teams={teams} />
          </>
        }
        actions={
          <>
            <Tooltip title={t('build:buildCardTip.equip', 'Equip Build')}>
              <span>
                <IconButton
                  size="small"
                  onClick={onEquipOpen}
                  disabled={!build.weaponId}
                  aria-label={t('build:buildCardTip.equip', 'Equip Build')}
                >
                  <CheckroomIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip
              title={t('build:buildCardTip.duplicate', 'Duplicate Build')}
            >
              <IconButton
                size="small"
                aria-label={t(
                  'build:buildCardTip.duplicate',
                  'Duplicate Build'
                )}
                onClick={() =>
                  database.builds.new({
                    characterKey,
                    name: t('build:buildRealCard.copy.nameReal', {
                      name: build.name,
                    }),
                    description: build.description,
                    artifactIds: { ...build.artifactIds },
                    weaponId: build.weaponId,
                    srcTeamCharId: build.srcTeamCharId,
                  })
                }
              >
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('build:buildCardTip.delete', 'Delete Build')}>
              <IconButton
                size="small"
                color="error"
                onClick={onDelete}
                aria-label={t('build:buildCardTip.delete', 'Delete Build')}
              >
                <DeleteForeverIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </>
        }
      />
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
  )
}

function TcRow({
  id,
  buildTc,
  teams,
  onDelete,
}: {
  id: string
  buildTc: BuildTc
  teams: number
  onDelete: () => void
}) {
  const { t } = useTranslation(['page_character', 'build', 'page_team'])
  const database = useDatabase()
  // (where it came from; one of rolls: none, its icon says it)
  const kind =
    buildTc.origin === 'import'
      ? t('page_team:buildSwitch.kind.import', 'Imported')
      : buildTc.origin === 'kqm'
        ? t('page_team:buildSwitch.kind.kqm', 'KQM')
        : buildTc.directStats
          ? t('page_team:buildSwitch.kind.directStats', 'Direct stats')
          : ''
  const sets = buildTc.directStats
    ? []
    : (Object.entries(buildTc.artifact.sets) as [ArtifactSetKey, number][])
        .filter(([, count]) => count >= 2)
        .map(([setKey, count]) => ({ setKey, count }))
  return (
    <Row
      icon={<ScienceIcon sx={{ color: '#c49bf0' }} />}
      name={buildTc.name}
      onRename={(name) => database.buildTcs.set(id, { name })}
      meta={
        <>
          {kind && <span>{kind}</span>}
          {!buildTc.directStats && (
            <Box
              component="img"
              src={weaponAsset(buildTc.weapon.key, true)}
              alt=""
              sx={{ width: 18, height: 18 }}
            />
          )}
          <SetIcons sets={sets} />
          <TeamsMeta teams={teams} />
        </>
      }
      actions={
        <>
          <Tooltip title={t('build:buildCardTip.duplicate', 'Duplicate Build')}>
            <IconButton
              size="small"
              aria-label={t('build:buildCardTip.duplicate', 'Duplicate Build')}
              onClick={() =>
                database.buildTcs.new({
                  ...structuredClone(buildTc),
                  name: t('build:buildTcCard.copy.nameTc', {
                    name: buildTc.name,
                  }),
                })
              }
            >
              <ContentCopyIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title={t('build:buildCardTip.delete', 'Delete Build')}>
            <IconButton
              size="small"
              color="error"
              onClick={onDelete}
              aria-label={t('build:buildCardTip.delete', 'Delete Build')}
            >
              <DeleteForeverIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </>
      }
    />
  )
}
