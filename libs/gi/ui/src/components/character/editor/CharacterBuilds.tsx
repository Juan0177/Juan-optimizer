import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { useBoolState } from '@genshin-optimizer/common/react-util'
import { artifactAsset, weaponAsset } from '@genshin-optimizer/gi/assets'
import type { ArtifactSetKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, BuildTc } from '@genshin-optimizer/gi/db'
import { CharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import BookmarkRoundedIcon from '@mui/icons-material/BookmarkRounded'
import CheckroomRoundedIcon from '@mui/icons-material/CheckroomRounded'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import ScienceRoundedIcon from '@mui/icons-material/ScienceRounded'
import { Box } from '@mui/material'
import { useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { buildUses } from '../../../util'
import { useBuildDelete } from '../../build/BuildDeleteDialog'
import { EquipBuildModal } from '../../build/EquipBuildModal'
import { NamedRow, RowAction, Rows, Section, TeamsMeta } from './parts'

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
    <Section
      folded
      title={t('charContentModal.builds', 'Saved builds')}
      count={count}
    >
      {dialog}
      <Rows>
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
      </Rows>
    </Section>
  )
}

function SetIcons({
  sets,
}: {
  sets: { setKey: ArtifactSetKey; count: number }[]
}) {
  const { t } = useTranslation('artifactNames_gen', { useSuspense: false })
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
            alt={t(setKey)}
            sx={{ width: 20, height: 20 }}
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
  const { t } = useTranslation(['page_character', 'build', 'ui'])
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
      <NamedRow
        icon={<BookmarkRoundedIcon sx={{ color: 'text.secondary' }} />}
        name={build.name}
        onRename={(name) => database.builds.set(id, { name })}
        meta={
          <>
            {weapon && (
              <WeaponImg
                weaponKey={weapon.key}
                ascended={weapon.ascension >= 2}
              />
            )}
            <SetIcons sets={sets} />
            <TeamsMeta teams={teams} />
          </>
        }
        actions={
          <>
            <RowAction
              label={t('charContentModal.equipBuild', 'Equip this build')}
              onClick={onEquipOpen}
              disabled={!build.weaponId}
            >
              <CheckroomRoundedIcon fontSize="small" />
            </RowAction>
            <RowAction
              label={t('charContentModal.duplicate', 'Duplicate')}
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
              <ContentCopyRoundedIcon fontSize="small" />
            </RowAction>
            <RowAction danger label={t('ui:delete')} onClick={onDelete}>
              <DeleteOutlineRoundedIcon fontSize="small" />
            </RowAction>
          </>
        }
      />
      <EquipBuildModal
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
  const { t } = useTranslation(['page_character', 'build', 'page_team', 'ui'])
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
    <NamedRow
      icon={<ScienceRoundedIcon sx={{ color: 'text.secondary' }} />}
      name={buildTc.name}
      onRename={(name) => database.buildTcs.set(id, { name })}
      meta={
        <>
          {kind && <span>{kind}</span>}
          {!buildTc.directStats && (
            <WeaponImg weaponKey={buildTc.weapon.key} ascended />
          )}
          <SetIcons sets={sets} />
          <TeamsMeta teams={teams} />
        </>
      }
      actions={
        <>
          <RowAction
            label={t('charContentModal.duplicate', 'Duplicate')}
            onClick={() =>
              database.buildTcs.new({
                ...structuredClone(buildTc),
                name: t('build:buildTcCard.copy.nameTc', {
                  name: buildTc.name,
                }),
              })
            }
          >
            <ContentCopyRoundedIcon fontSize="small" />
          </RowAction>
          <RowAction danger label={t('ui:delete')} onClick={onDelete}>
            <DeleteOutlineRoundedIcon fontSize="small" />
          </RowAction>
        </>
      }
    />
  )
}

function WeaponImg({
  weaponKey,
  ascended,
}: {
  weaponKey: WeaponKey
  ascended: boolean
}) {
  const { t } = useTranslation('weaponNames_gen', { useSuspense: false })
  return (
    <Box
      component="img"
      src={weaponAsset(weaponKey, ascended)}
      alt={t(weaponKey)}
      sx={{ width: 20, height: 20 }}
    />
  )
}
