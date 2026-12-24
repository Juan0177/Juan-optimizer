import { useDataManagerValues } from '@genshin-optimizer/common/database-ui'
import { useBoolState } from '@genshin-optimizer/common/react-util'
import { bareGear } from '@genshin-optimizer/engine/optimizers/team'
import type { ArtifactSlotKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { GeneratedBuild } from '@genshin-optimizer/gi/db'
import {
  CharacterContext,
  TeamCharacterContext,
  useArtifact,
  useDatabase,
  useEquippedInTeam,
  useWeapon,
} from '@genshin-optimizer/gi/db-ui'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  ArtifactFace,
  DataContext,
  EmptyGearFace,
  EquipBuildModal,
  GearRatingLine,
  OptTargetContext,
  resolveInfo,
  SheetStats,
  StatDisplayComponent,
  WeaponFace,
} from '@genshin-optimizer/gi/ui'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { uiInput as input } from '@genshin-optimizer/gi/wr'
import BookmarkAddOutlinedIcon from '@mui/icons-material/BookmarkAddOutlined'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import CheckroomIcon from '@mui/icons-material/Checkroom'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import ScienceIcon from '@mui/icons-material/Science'
import { Box, Button, IconButton, Tooltip, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { memo, useContext, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { GearRatingProvider } from '../../../../Benchmark/GearRatingProvider'
import { SetLine, wornSets } from '../../../../SetLine'
import { Disclosure, Panel, type } from '../../../../TeamOptimize/ui'
import { GearTiles } from '../../../GearTiles'
import { TeammatesGear } from '../../../TeammatesGear'
import { useSaveBuild } from '../../../useSaveBuild'
import { useOpenTheorycraft } from '../../TabUpgradeOpt/ImproveSections'
import { BuildFigure } from './BuildFigure'
import { ArtifactPieceModal, WeaponPieceModal } from './BuildPieceModal'
import { targetText } from './targetText'

/**
 * A generated build: what it gives for the target, its pieces and main stats, and all its stats
 * and damage when opened; to equip, save or theorycraft. In its own `DataContext`.
 */
export const BuildResult = memo(function BuildResult({
  label,
  figure,
  build,
  current,
  disabled,
  onRemove,
  mainStatAssumptionLevel,
}: {
  label: ReactNode
  /** Its figure, when its stats do not have it (the team's rotation) */
  figure?: ReactNode
  build: GeneratedBuild
  /** The open build's stats */
  current: UIData
  disabled: boolean
  /** Takes it off the list (one added from the graph) */
  onRemove?: () => void
  mainStatAssumptionLevel: number
}) {
  const { t } = useTranslation(['page_character_optimize', 'page_team'])
  const database = useDatabase()
  const {
    teamId,
    teamCharId,
    teamChar: { key: characterKey },
    loadoutDatum: { buildType, buildId },
  } = useContext(TeamCharacterContext)
  const { character } = useContext(CharacterContext)
  const { data, compareData } = useContext(DataContext)
  const { artifactIds } = build
  const weaponId = build.weaponId ?? data.get(input.weapon.id).value ?? ''
  const builds = useDataManagerValues(database.builds)
  const [open, setOpen] = useState(false)
  const [equipping, onEquipping, onEquipped] = useBoolState()
  const [piece, setPiece] = useState<ArtifactSlotKey | 'weapon'>()
  const { weaponUsedInTeamCharKey, artUsedInTeamCharKeys } = useEquippedInTeam(
    weaponId,
    artifactIds
  )

  const arts = allArtifactSlotKeys.map((slotKey) =>
    database.arts.get(artifactIds[slotKey])
  )
  const sets = wornSets(arts)
  const same = (
    ids: Partial<Record<ArtifactSlotKey, string>>,
    weapon: string | undefined
  ) =>
    weapon === weaponId &&
    allArtifactSlotKeys.every((s) => (ids[s] || '') === (artifactIds[s] || ''))
  const saved = builds.filter(
    (b) => b.characterKey === characterKey && same(b.artifactIds, b.weaponId)
  )
  const worn = same(character.equippedArtifacts, character.equippedWeapon)
  // (a saved build open: Equip changes that build)
  const target = buildType === 'real' ? database.builds.get(buildId) : undefined
  const isOpen = target
    ? same(target.artifactIds, target.weaponId)
    : buildType === 'equipped' && worn
  const pieceId = (from: UIData, slotKey: ArtifactSlotKey) =>
    from.get(input.art[slotKey].id).value?.toString() || undefined

  const theorycraft = useOpenTheorycraft()
  const buildName = () => {
    const names = sets.map(([setKey]) => t(`artifactNames_gen:${setKey}`))
    return names.length
      ? t('buildResult.nameSets', {
          defaultValue: 'Optimized: {{sets}}',
          sets: names.join(' + '),
        })
      : t('buildResult.name', 'Optimized build')
  }
  const save = useSaveBuild()
  const equip = () => {
    if (target) {
      database.builds.set(buildId, {
        weaponId,
        artifactIds: { ...artifactIds },
      })
      return
    }
    const location = charKeyToLocCharKey(characterKey)
    for (const slotKey of allArtifactSlotKeys) {
      const id = artifactIds[slotKey]
      const old = character.equippedArtifacts[slotKey]
      if (id) database.arts.set(id, { location })
      else if (old && database.arts.get(old))
        database.arts.set(old, { location: '' })
    }
    if (database.weapons.get(weaponId))
      database.weapons.set(weaponId, { location })
  }

  return (
    <GearRatingProvider
      teamId={teamId}
      characterKey={characterKey}
      gear={bareGear(arts, database.weapons.get(weaponId))}
    >
      <Panel>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 1.5,
            rowGap: 1,
            mb: 1.25,
          }}
        >
          <Typography
            component="h3"
            sx={{ ...type.title, color: 'text.secondary' }}
          >
            {label}
          </Typography>
          {figure ?? <TargetFigure current={current} />}
          {(worn || !!saved.length) && (
            <State
              worn={worn}
              saved={saved.map((b) => b.name)}
              label={
                worn
                  ? t('buildResult.worn', 'Equipped now')
                  : t('buildResult.saved', {
                      defaultValue: 'Saved as “{{name}}”',
                      name: saved[0].name,
                    })
              }
            />
          )}
          <Box
            sx={{
              display: 'flex',
              gap: 1,
              ml: 'auto',
              flex: { xs: '1 1 100%', sm: '0 0 auto' },
              flexWrap: { xs: 'wrap', sm: 'nowrap' },
              '& > .MuiButton-root': { flex: { xs: '1 1 auto', sm: 'none' } },
            }}
          >
            {onRemove && (
              <Tooltip title={t('removeBuildButton')}>
                <IconButton
                  size="small"
                  aria-label={t('removeBuildButton')}
                  onClick={onRemove}
                  sx={{
                    color: 'text.secondary',
                    '&:hover': { color: 'error.light' },
                  }}
                >
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              startIcon={<ScienceIcon />}
              onClick={() =>
                theorycraft(
                  database.buildTcs.newFromBuild(
                    characterKey,
                    database.weapons.get(weaponId),
                    arts,
                    teamCharId
                  ),
                  buildName()
                )
              }
            >
              {t('buildResult.theorycraft', 'Theorycraft')}
            </Button>
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              startIcon={<BookmarkAddOutlinedIcon />}
              disabled={!!saved.length}
              onClick={() =>
                save({
                  name: buildName(),
                  artifactIds: { ...artifactIds },
                  weaponId,
                })
              }
            >
              {t('buildResult.save', 'Save')}
            </Button>
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              startIcon={<CheckroomIcon />}
              disabled={disabled || isOpen}
              onClick={onEquipping}
            >
              {target
                ? t('buildResult.useInBuild', 'Use in this build')
                : t('buildResult.equip', 'Equip')}
            </Button>
          </Box>
        </Box>
        <GearTiles>
          <Weapon
            id={weaponId}
            taken={!!weaponUsedInTeamCharKey}
            onClick={() => setPiece('weapon')}
          />
          {allArtifactSlotKeys.map((slotKey) => (
            <Artifact
              key={slotKey}
              slotKey={slotKey}
              id={artifactIds[slotKey]}
              taken={!!artUsedInTeamCharKeys[slotKey]}
              mainStatLevel={mainStatAssumptionLevel}
              onClick={() => setPiece(slotKey)}
            />
          ))}
        </GearTiles>
        <TeammatesGear
          keys={[
            weaponUsedInTeamCharKey,
            ...Object.values(artUsedInTeamCharKeys),
          ]}
        />
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 2,
            rowGap: 0.5,
            mt: 1.25,
          }}
        >
          {arts.some(Boolean) && (
            <GearRatingLine
              arts={arts}
              before={
                compareData &&
                allArtifactSlotKeys.map((slotKey) =>
                  database.arts.get(pieceId(compareData, slotKey))
                )
              }
            />
          )}
          {sets.map(([setKey, n]) => (
            <SetLine key={setKey} setKey={setKey} n={n} />
          ))}
        </Box>
        <Box sx={{ mt: 0.75 }}>
          <SheetStats wide data={data} compareData={compareData} />
        </Box>
        <Disclosure
          label={t('buildResult.allStats', 'All stats and damage')}
          open={open}
          onToggle={() => setOpen((o) => !o)}
          sx={{ mt: 0.5, mb: -0.5 }}
        >
          <Box sx={{ pt: 0.5, pb: 1 }}>
            <StatDisplayComponent />
          </Box>
        </Disclosure>
        {equipping && (
          <EquipBuildModal
            show
            buildId={target ? buildId : undefined}
            currentWeaponId={
              target ? target.weaponId : character.equippedWeapon
            }
            currentArtifactIds={
              target ? target.artifactIds : character.equippedArtifacts
            }
            newWeaponId={weaponId}
            newArtifactIds={artifactIds}
            onEquip={equip}
            onHide={onEquipped}
          />
        )}
        {piece === 'weapon' && (
          <WeaponPieceModal
            id={weaponId}
            currentId={(compareData ?? current).get(input.weapon.id).value}
            onClose={() => setPiece(undefined)}
          />
        )}
        {piece && piece !== 'weapon' && artifactIds[piece] && (
          <ArtifactPieceModal
            id={artifactIds[piece]}
            slotKey={piece}
            currentId={pieceId(compareData ?? current, piece)}
            mainStatAssumptionLevel={mainStatAssumptionLevel}
            onClose={() => setPiece(undefined)}
          />
        )}
      </Panel>
    </GearRatingProvider>
  )
})

/** The target's value with this build, and the change from the open one */
function TargetFigure({ current }: { current: UIData }) {
  const { data } = useContext(DataContext)
  const { target } = useContext(OptTargetContext)
  const node = target && data.getDisplayAt(target)
  if (!node || node.isEmpty) return null
  const { unit } = resolveInfo(node.info)
  const before = current.getDisplayAt(target)?.value
  return (
    <BuildFigure
      value={targetText(node.value, unit)}
      gain={before ? node.value / before - 1 : undefined}
    />
  )
}

function State({
  worn,
  saved,
  label,
}: {
  worn: boolean
  saved: string[]
  label: string
}) {
  const { t } = useTranslation('page_character_optimize')
  const more = worn ? saved : saved.slice(1)
  return (
    <Tooltip
      title={
        more.length
          ? `${t('buildResult.savedAs', 'Saved as')}: ${saved.join(', ')}`
          : ''
      }
    >
      <Box
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.5,
          color: worn ? giTokens.signal : 'text.secondary',
          minWidth: 0,
          maxWidth: { xs: '100%', sm: 360 },
        }}
      >
        <CheckRoundedIcon sx={{ fontSize: 16, flexShrink: 0 }} />
        <Typography noWrap sx={{ ...type.label, color: 'inherit' }}>
          {label}
        </Typography>
      </Box>
    </Tooltip>
  )
}

function Weapon({
  id,
  taken,
  onClick,
}: {
  id: string
  taken: boolean
  onClick: () => void
}) {
  const { t } = useTranslation('page_character_optimize')
  const {
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  const weapon = useWeapon(id)
  if (!weapon)
    return (
      <EmptyGearFace weaponTypeKey={getCharStat(characterKey).weaponType} />
    )
  return (
    <WeaponFace
      weapon={weapon}
      label={t('buildResult.look', 'Look at this piece')}
      wearer={weapon.location}
      taken={taken}
      onClick={onClick}
    />
  )
}

function Artifact({
  slotKey,
  id,
  taken,
  mainStatLevel,
  onClick,
}: {
  slotKey: ArtifactSlotKey
  id: string | undefined
  taken: boolean
  mainStatLevel: number
  onClick: () => void
}) {
  const { t } = useTranslation('page_character_optimize')
  const art = useArtifact(id)
  if (!art) return <EmptyGearFace slotKey={slotKey} />
  return (
    <ArtifactFace
      art={art}
      label={t('buildResult.look', 'Look at this piece')}
      wearer={art.location}
      taken={taken}
      mainStatLevel={mainStatLevel}
      onClick={onClick}
    />
  )
}
