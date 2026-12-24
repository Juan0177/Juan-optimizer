import {
  CardThemed,
  ModalWrapper,
  useBottomBar,
} from '@genshin-optimizer/common/ui'
import { notEmpty } from '@genshin-optimizer/common/util'
import type { ArtifactSlotKey, LocationKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import {
  CharacterContext,
  TeamCharacterContext,
  useArtifact,
  useDatabase,
  useDBMeta,
  useWeapon,
} from '@genshin-optimizer/gi/db-ui'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import CheckroomIcon from '@mui/icons-material/Checkroom'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import {
  alpha,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  IconButton,
  TextField,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { Fragment, useContext, useId, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import type { dataContextObj } from '../../context'
import { DataContext } from '../../context'
import { useCharData, useTeamData } from '../../hooks'
import { undoableGearChange } from '../../util'
import { StatDisplayComponent } from '../character/StatDisplayComponent'
import { CharacterName } from '../character/Trans'
import { ArtifactFace, EmptyGearFace, WeaponFace } from '../gear/GearFace'
import { GearRatingLine } from '../gear/GearRating'
import { showUndoToast } from '../UndoToast'

export type EquipBuildModalProps = {
  /** The saved build it changes (absent: what the character wears) */
  buildId?: string
  currentWeaponId: string | undefined
  currentArtifactIds: Record<ArtifactSlotKey, string | undefined>
  newWeaponId: string | undefined
  newArtifactIds: Record<ArtifactSlotKey, string | undefined>
  onEquip: () => void
  onHide: () => void
  show: boolean
}

/**
 * A change of gear, looked at first: each piece now and after, whose gear it takes, and the stats
 * it moves; then a toast that undoes it
 */
export function EquipBuildModal(props: EquipBuildModalProps) {
  const titleId = useId()
  return (
    <ModalWrapper
      open={props.show}
      onClose={props.onHide}
      containerProps={{ maxWidth: 'lg' }}
      aria-labelledby={titleId}
    >
      <Content {...props} titleId={titleId} />
    </ModalWrapper>
  )
}

const labelSx = {
  fontSize: 12.5,
  fontWeight: 600,
  color: 'text.secondary',
} as const
/** (on a phone the pairs are one under the other, labelled once) */
const labelOf = (pair: number) => ({
  ...labelSx,
  alignSelf: 'center',
  display: { xs: pair ? 'none' : 'block', md: 'block' },
})

function Content({
  titleId,
  ...props
}: EquipBuildModalProps & { titleId: string }) {
  const { t } = useTranslation(['build', 'page_team'])
  const {
    buildId,
    currentWeaponId,
    currentArtifactIds,
    newWeaponId,
    newArtifactIds,
    onHide,
    onEquip,
  } = props
  const [name, setName] = useState('')
  const [copyCurrent, setCopyCurrent] = useState(false)
  const footer = useBottomBar<HTMLDivElement>()
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { teamCharId } = useContext(TeamCharacterContext)
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)

  const slots = allArtifactSlotKeys.filter(
    (slotKey) =>
      (currentArtifactIds[slotKey] || '') !== (newArtifactIds[slotKey] || '')
  )
  const weaponChanged =
    !!newWeaponId && newWeaponId !== (currentWeaponId || undefined)
  const changes = slots.length + +weaponChanged
  const inPairs = changes < 3
  const artsOf = (ids: typeof newArtifactIds) =>
    Object.values(ids).map((id) => database.arts.get(id))
  const buildName = buildId ? database.builds.get(buildId)?.name : undefined
  const currentName = buildName ?? t('buildDisplay.equipped')
  const wearsSomething = allArtifactSlotKeys.some((s) => currentArtifactIds[s])

  const equip = () => {
    if (copyCurrent)
      database.builds.new({
        characterKey,
        name: name || t('equipBuildModal.newName', { currentName }),
        artifactIds: { ...currentArtifactIds },
        weaponId: currentWeaponId,
        srcTeamCharId: teamCharId,
      })
    const undo = undoableGearChange(database, buildId, onEquip)
    showUndoToast({
      message: buildName
        ? t('equipBuildModal.changed', {
            defaultValue: '“{{name}}” changed',
            name: buildName,
          })
        : t('equipBuildModal.done', 'Equipped'),
      undo,
    })
    onHide()
  }

  const note = buildName ? (
    <Typography sx={labelSx}>
      {t(
        'equipBuildModal.savedOnly',
        'Only this saved build changes: no piece moves between characters.'
      )}
    </Typography>
  ) : (
    <TakenFrom
      weaponId={weaponChanged ? newWeaponId : undefined}
      artifactIds={slots.map((slotKey) => newArtifactIds[slotKey])}
      characterKey={characterKey}
    />
  )
  return (
    // (clipped, not hidden: a hidden overflow would keep the footer from staying in view)
    <CardThemed sx={{ overflow: 'clip' }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: { xs: 1.5, sm: 2.5 },
          pt: 1.5,
          pb: 0.5,
        }}
      >
        <CheckroomIcon sx={{ color: 'text.secondary' }} />
        <Typography
          id={titleId}
          component="h2"
          noWrap
          sx={{ flex: 1, fontSize: 16, fontWeight: 650 }}
        >
          {buildName ? (
            t('equipBuildModal.titleBuild', {
              defaultValue: 'Change “{{name}}”',
              name: buildName,
            })
          ) : (
            <Trans t={t} i18nKey="equipBuildModal.titleCharacter">
              Equip on{' '}
              <CharacterName characterKey={characterKey} gender={gender} />
            </Trans>
          )}
        </Typography>
        <IconButton
          onClick={onHide}
          aria-label={t('equipBuildModal.cancel')}
          sx={{ mr: -1 }}
        >
          <CloseRoundedIcon />
        </IconButton>
      </Box>
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
          px: { xs: 1.5, sm: 2.5 },
          pt: 1,
          pb: 2,
        }}
      >
        {/* Each piece now and after: side by side on a phone or for one or two, else in two rows */}
        <Box
          sx={(theme) => ({
            display: 'grid',
            gap: 1,
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            [theme.breakpoints.up('md')]: inPairs
              ? {
                  // (one: as wide as the stats' columns under it)
                  gridTemplateColumns: `repeat(${changes < 2 ? 3 : 4}, minmax(0, 1fr))`,
                }
              : {
                  gridTemplateColumns: 'auto',
                  gridTemplateRows: 'auto auto',
                  gridAutoFlow: 'column',
                  gridAutoColumns: 'minmax(0, 1fr)',
                },
          })}
        >
          {[...Array(inPairs ? changes : 1).keys()].map((pair) => (
            <Fragment key={pair}>
              <Typography sx={labelOf(pair)}>
                {t('equipBuildModal.now', 'Now')}
              </Typography>
              <Typography sx={labelOf(pair)}>
                {t('equipBuildModal.after', 'After')}
              </Typography>
            </Fragment>
          ))}
          {changes === 1 && (
            <Box sx={{ display: { xs: 'none', md: 'block' } }} />
          )}
          {weaponChanged && (
            <>
              <WeaponPiece id={currentWeaponId} characterKey={characterKey} />
              <WeaponPiece id={newWeaponId} characterKey={characterKey} />
            </>
          )}
          {slots.map((slotKey) => (
            <Fragment key={slotKey}>
              <ArtifactPiece
                id={currentArtifactIds[slotKey]}
                slotKey={slotKey}
              />
              <ArtifactPiece id={newArtifactIds[slotKey]} slotKey={slotKey} />
            </Fragment>
          ))}
          {changes === 1 && (
            <Box
              sx={{
                gridColumn: { xs: '1 / -1', md: 3 },
                gridRow: { md: 2 },
                pl: { md: 1 },
              }}
            >
              {note}
            </Box>
          )}
        </Box>
        {changes !== 1 && note}
        {!!slots.length && (
          <GearRatingLine
            arts={artsOf(newArtifactIds)}
            before={artsOf(currentArtifactIds)}
          />
        )}
        <DataWrapper {...props}>
          <StatDisplayComponent changedOnly columns={{ xs: 1, sm: 2, md: 3 }} />
        </DataWrapper>
      </Box>
      <Box
        ref={footer}
        sx={{
          position: 'sticky',
          bottom: 0,
          zIndex: 1,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 1,
          px: { xs: 1.5, sm: 2.5 },
          py: 1.25,
          bgcolor: giTokens.panel,
          borderTop: `1px solid ${giTokens.hairlineStrong}`,
        }}
      >
        {wearsSomething && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              columnGap: 1.5,
              rowGap: 1,
              mr: 'auto',
            }}
          >
            <FormControlLabel
              sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: 13.5 } }}
              label={
                buildName
                  ? t(
                      'equipBuildModal.keepCopy',
                      'Keep a copy of this build as it is now'
                    )
                  : t(
                      'equipBuildModal.saveCurrent',
                      'Save the current gear as a build first'
                    )
              }
              control={
                <Checkbox
                  size="small"
                  checked={copyCurrent}
                  onChange={(_, on) => setCopyCurrent(on)}
                />
              }
            />
            {copyCurrent && (
              <TextField
                size="small"
                aria-label={t('equipBuildModal.label')}
                placeholder={t('equipBuildModal.newName', { currentName })}
                value={name}
                onChange={(e) => setName(e.target.value)}
                sx={{ width: 240 }}
              />
            )}
          </Box>
        )}
        <Button color="inherit" onClick={onHide}>
          {t('equipBuildModal.cancel')}
        </Button>
        <Button
          variant="contained"
          disabled={!slots.length && !weaponChanged}
          onClick={equip}
          sx={slots.length || weaponChanged ? giCtaSx : undefined}
        >
          {buildName
            ? t('equipBuildModal.change', 'Change this build')
            : t('equipBuildModal.equip')}
        </Button>
      </Box>
    </CardThemed>
  )
}

function ArtifactPiece({
  id,
  slotKey,
}: {
  id: string | undefined
  slotKey: ArtifactSlotKey
}) {
  const art = useArtifact(id)
  if (!art) return <EmptyGearFace slotKey={slotKey} />
  return <ArtifactFace art={art} label="" wearer={art.location} />
}

function WeaponPiece({
  id,
  characterKey,
}: {
  id: string | undefined
  characterKey: Parameters<typeof getCharStat>[0]
}) {
  const weapon = useWeapon(id)
  if (!weapon)
    return (
      <EmptyGearFace weaponTypeKey={getCharStat(characterKey).weaponType} />
    )
  return <WeaponFace weapon={weapon} label="" wearer={weapon.location} />
}

/** Whose gear an Equip takes, and what they get for it */
function TakenFrom({
  weaponId,
  artifactIds,
  characterKey,
}: {
  weaponId: string | undefined
  artifactIds: (string | undefined)[]
  characterKey: Parameters<typeof charKeyToLocCharKey>[0]
}) {
  const { t } = useTranslation('build')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const owners = [
    ...new Set<LocationKey>([
      database.weapons.get(weaponId)?.location ?? '',
      ...artifactIds.map((id) => database.arts.get(id)?.location ?? ''),
    ]),
  ].flatMap((location) =>
    location && location !== charKeyToLocCharKey(characterKey) ? [location] : []
  )
  if (!owners.length) return null
  return (
    <Typography
      sx={(theme) => ({
        px: 1.25,
        py: 0.875,
        fontSize: 13,
        borderRadius: 1,
        color: 'warning.light',
        bgcolor: alpha(theme.palette.warning.main, 0.07),
        boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.warning.main, 0.25)}`,
      })}
    >
      {t('equipBuildModal.takenFrom', 'Takes gear from')}{' '}
      {owners.map((location, i) => (
        <Fragment key={location}>
          {i > 0 && ', '}
          <strong>
            <CharacterName
              characterKey={database.chars.LocationToCharacterKey(location)}
              gender={gender}
            />
          </strong>
        </Fragment>
      ))}
      {'. '}
      {t(
        'equipBuildModal.takenSwap',
        'They get the pieces it replaces, or nothing if there is none.'
      )}
    </Typography>
  )
}

function DataWrapper(props: EquipBuildModalProps & { children: ReactNode }) {
  const { children, ...rest } = props
  const { teamId } = useContext(TeamCharacterContext)
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  if (teamId) return <TeamDataWrapper {...props}>{children}</TeamDataWrapper>
  if (characterKey)
    return <CharacterDataWrapper {...rest}>{children}</CharacterDataWrapper>
  return null
}
function useArtifacts(
  artifacts: Record<ArtifactSlotKey, string | undefined> | undefined
) {
  const database = useDatabase()
  return useMemo(
    () =>
      artifacts
        ? Object.values(artifacts)
            .filter(notEmpty)
            .map((id) => database.arts.get(id))
            .filter(notEmpty)
        : undefined,
    [database, artifacts]
  )
}
function TeamDataWrapper(
  props: EquipBuildModalProps & { children: ReactNode }
) {
  const { children, ...rest } = props
  const {
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  const curArtifacts = useArtifacts(rest.currentArtifactIds)
  const newArtifacts = useArtifacts(rest.newArtifactIds)
  const curWeapon = useWeapon(rest.currentWeaponId)
  const newWeapon = useWeapon(rest.newWeaponId)
  const curData = useTeamData(0, curArtifacts, curWeapon)
  const newData = useTeamData(0, newArtifacts, newWeapon)

  const value = useMemo(() => {
    const data = newData?.[characterKey]?.target
    return (
      data &&
      ({
        data: data,
        compareData: curData?.[characterKey]?.target,
        teamData: newData,
      } as dataContextObj)
    )
  }, [newData, characterKey, curData])
  if (!value) return
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

function CharacterDataWrapper(
  props: EquipBuildModalProps & { children: ReactNode }
) {
  const { children, ...rest } = props
  const {
    character: { key: characterKey },
  } = useContext(CharacterContext)
  const curArtifacts = useArtifacts(rest.currentArtifactIds)
  const newArtifacts = useArtifacts(rest.newArtifactIds)
  const curWeapon = useWeapon(rest.currentWeaponId)
  const newWeapon = useWeapon(rest.newWeaponId)
  const curData = useCharData(characterKey, 0, curArtifacts, curWeapon)
  const newData = useCharData(characterKey, 0, newArtifacts, newWeapon)

  const value = useMemo(() => {
    const data = newData?.[characterKey]?.target
    return (
      data &&
      ({
        data: data,
        compareData: curData?.[characterKey]?.target,
        teamData: newData,
      } as dataContextObj)
    )
  }, [newData, characterKey, curData])
  if (!value) return
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}
