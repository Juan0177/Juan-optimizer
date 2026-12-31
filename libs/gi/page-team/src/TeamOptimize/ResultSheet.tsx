import { BootstrapTooltip } from '@genshin-optimizer/common/ui'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import type {
  RotationPace,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import { memberCharacter } from '@genshin-optimizer/engine/team'
import {
  artifactDefIcon,
  characterAsset,
  weaponAsset,
} from '@genshin-optimizer/gi/assets'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys, maxLevel } from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon, TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import type { KqmCardData } from '@genshin-optimizer/gi/share-picture'
import {
  BETA_LABEL,
  cardRotations,
  joinNotes,
  kqmCardFace,
} from '@genshin-optimizer/gi/share-picture'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { giTokens } from '@genshin-optimizer/gi/theme'
import type { RunEnemy } from '@genshin-optimizer/gi/ui'
import {
  ArtifactCardPico,
  ArtifactSetName,
  ArtifactSetTooltip,
  bentoTileInSx,
  bentoTileSx,
  CharacterName,
  EnemySummary,
  enemyDetails,
  levelText,
  quickTooltipProps,
  TeamPictureDialog,
  tcPieces,
  WeaponDetails,
  WeaponName,
} from '@genshin-optimizer/gi/ui'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Typography,
  useTheme,
} from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import type { TFunction } from 'i18next'
import type { MouseEvent, ReactNode } from 'react'
import { Fragment, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { picturedGameMode } from '../Enemy/gameMode'
import {
  formatRateFull,
  mainStatCaption,
  secondsText,
  siteDecimal,
  siteSeconds,
} from './format'
import { betaOf, shareStamp } from './kqmTeamCard'
import { memberLevel, NewDot } from './memberBadges'
import type { ResultDetailsData } from './ResultDetails'
import {
  firstRotationNote,
  shownField,
  shownLength,
  usePacedPlay,
} from './rotationLength'
import { useMemberNames } from './rotationReplay'
import { type ShownRotation, shownRotation } from './shownRotation'
import { focusSx, numSx, pieceCaptionSx } from './ui'

/** The sheet's grid lines, and a cell's surface tinted toward a color */
const LINE = alpha(giTokens.parchment, 0.1)
type Row = {
  characterKey: CharacterKey
  color: string
  constellation: number | undefined
  levelBelowCap?: number
  weapon?: { key: WeaponKey; refinement: number }
  /** The weapon as its tooltip reads it */
  weaponDetails?: ICachedWeapon
  sets: [ArtifactSetKey, number][]
  damage: number
  share: number
  field?: string
  er?: string
}

/** A tab's written rotation as `shownRotation` has it, and its members' names */
export function useShownRotation(
  teamId: string,
  members: readonly TeamOptMember[],
  tab: 'inventory' | 'kqm'
) {
  const { t } = useTranslation('page_team')
  const document = useTeam(teamId)?.rotationDocuments?.[tab]
  const names = useMemberNames(members)
  const rotation = useMemo(
    () => shownRotation(document, names, t as unknown as TFunction),
    [document, names, t]
  )
  return { names, rotation }
}

/** What the sheet shows (its picture too): the members' rows, the written rotation, the totals */
function useSheetData({
  teamId,
  members,
  result,
  details,
  runTeamOpt,
  rotationTime,
}: {
  teamId: string
  members: readonly TeamOptMember[]
  result: TeamOptResult
  details: ResultDetailsData | undefined
  runTeamOpt: TeamOpt
  rotationTime?: number
}) {
  const theme = useTheme()
  const database = useDatabase()
  const team = useTeam(teamId)
  const { names, rotation } = useShownRotation(teamId, members, 'inventory')
  const { total } = result.after
  const paced = usePacedPlay(result)
  const field = shownField(paced)
  const fieldTimes = runTeamOpt.energyCalculator?.members
  const rows: Row[] = members.map((member) => {
    const { characterKey, isTc, loadoutDatum } = member
    const level = memberLevel(database, member)?.level
    const element = getCharEle(characterKey)
    const palette = (
      theme.palette as unknown as Record<string, { main: string } | undefined>
    )[element]
    const build = result.builds[characterKey]
    const tc =
      !build && isTc ? database.buildTcs.get(loadoutDatum.buildTcId) : undefined
    const weaponId = result.weapons?.[characterKey]
    const weapon = tc
      ? tc.weapon
      : weaponId
        ? database.weapons.get(weaponId)
        : undefined
    const count: Partial<Record<ArtifactSetKey, number>> = tc
      ? { ...tc.artifact.sets }
      : {}
    if (!tc)
      for (const id of Object.values(build ?? {})) {
        const setKey = id ? database.arts.get(id)?.setKey : undefined
        if (setKey) count[setKey] = (count[setKey] ?? 0) + 1
      }
    const damage = result.after.members[characterKey] ?? 0
    const fieldTime = fieldTimes?.[characterKey]?.fieldTime
    const playedField = field?.[characterKey]
    const er = details?.after[characterKey]?.find(
      ([k]) => k === 'enerRech_'
    )?.[1]
    return {
      characterKey,
      color: palette?.main ?? giTokens.parchment,
      constellation: memberCharacter(database, member)?.constellation,
      ...(level !== undefined && level < maxLevel && { levelBelowCap: level }),
      weapon: weapon && { key: weapon.key, refinement: weapon.refinement },
      weaponDetails: tc
        ? ({
            id: 'tc:weapon',
            ...tc.weapon,
            location: '',
            lock: false,
          } as ICachedWeapon)
        : (weapon as ICachedWeapon | undefined),
      sets: (Object.entries(count) as [ArtifactSetKey, number][])
        .filter(([, n]) => n >= 2)
        .sort(([, a], [, b]) => b - a),
      damage,
      share: total > 0 ? damage / total : 0,
      // (as the rotation played with the result's weapons; an older result: the ER calculator's)
      field:
        playedField !== undefined
          ? siteSeconds(playedField)
          : rotationTime && fieldTime !== undefined
            ? siteSeconds((fieldTime / 100) * rotationTime)
            : undefined,
      er: er && `${Math.round(er.value * 100)}%`,
    }
  })
  const hasField = rows.some((r) => r.field)
  const optimized = result.optimized.length > 0
  return {
    team,
    names,
    rotation,
    rows,
    total,
    hasField,
    optimized,
    pace: paced.pace,
  }
}

/**
 * A Team optimize result as a theorycrafting sheet: one row per member (its weapon, sets and
 * artifacts, its damage, share, field time and ER), the totals, the written rotation and notes. A
 * row picks its member for the equipment compared below; the name opens its stats.
 */
export function ResultSheet({
  teamId,
  members,
  result,
  details,
  runTeamOpt,
  rotationTime,
  enemy,
  reveal,
  onViewStats,
  onPicture,
  selected,
  onSelect,
  compare,
}: {
  teamId: string
  /** In the team's order */
  members: readonly TeamOptMember[]
  result: TeamOptResult
  details: ResultDetailsData | undefined
  runTeamOpt: TeamOpt
  rotationTime?: number
  enemy?: RunEnemy
  /** A fresh result: it comes in */
  reveal?: boolean
  onViewStats: (characterKey: CharacterKey) => void
  /** Opens the sheet as a picture to share */
  onPicture: () => void
  /** The member whose equipment is compared below (the inspector) */
  selected?: CharacterKey
  /** Picks a member for it (undefined for one it can't compare: kept, TC) */
  onSelect?: (characterKey: CharacterKey) => (() => void) | undefined
  /** The pieces new to a member against what it has equipped are marked */
  compare?: boolean
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { rotation, rows, total, hasField, optimized, pace } = useSheetData({
    teamId,
    members,
    result,
    details,
    runTeamOpt,
    rotationTime,
  })
  const viewLabel = t('teamOpt.result.viewStats', 'View stats')
  const views: SheetRowView[] = rows.map((row) => {
    const pick = onSelect?.(row.characterKey)
    return {
      characterKey: row.characterKey,
      color: row.color,
      constellation: row.constellation,
      levelBelowCap: row.levelBelowCap,
      weapon: row.weapon && (
        <SheetWeapon weapon={row.weapon} details={row.weaponDetails} />
      ),
      sets: <SheetSets sets={row.sets} />,
      gear: (
        <SheetPieces
          member={members.find((m) => m.characterKey === row.characterKey)}
          build={result.builds[row.characterKey]}
          compare={!!compare && result.optimized.includes(row.characterKey)}
          database={database}
        />
      ),
      damage: row.damage,
      share: row.share,
      field: row.field,
      er: row.er,
      selected: row.characterKey === selected,
      // (a member it can't compare opens its stats)
      onPick: pick ?? (() => onViewStats(row.characterKey)),
      pickTitle: pick
        ? t('teamOpt.sheet.compareTip', 'Compare its equipment below')
        : viewLabel,
      onName: () => onViewStats(row.characterKey),
    }
  })
  return (
    <SheetBody
      onPicture={onPicture}
      gearLabel={t('teamOpt.sheet.colArtifacts', 'Artifacts')}
      rows={views}
      total={total}
      rotationTime={rotationTime}
      pace={pace}
      hasField={hasField}
      rotation={rotation}
      reveal={reveal}
      notes={
        <>
          <span>
            {optimized
              ? t(
                  'teamOpt.sheet.notesOptimized',
                  'Optimized with your artifacts'
                )
              : t('teamOpt.sheet.notesAsIs', 'Builds run as they are')}
          </span>
          {enemy && (
            <>
              <span aria-hidden>·</span>
              <span>{t('teamOpt.result.enemy', 'Enemy')}</span>
              <EnemySummary enemy={enemy} />
            </>
          )}
        </>
      }
    />
  )
}

/** A member's row in a sheet, as its tab makes it */
export interface SheetRowView {
  characterKey: CharacterKey
  color: string
  constellation?: number
  /** Its level, when below the cap (shown so a picture of the sheet does not pass it off as built) */
  levelBelowCap?: number
  weapon?: ReactNode
  sets?: ReactNode
  /** Its artifacts (Team optimize) or rolls (KQM) */
  gear?: ReactNode
  damage: number
  share: number
  field?: string
  er?: string
  /** Its ER is short of what it needs */
  erShort?: boolean
  selected?: boolean
  /** The row picks its member (absent: it can't be picked) */
  onPick?: () => void
  pickTitle?: string
  /** Its name opens its stats */
  onName?: () => void
}

const RULE = giTokens.hairline
const headSx = {
  minWidth: 0,
  px: 1.25,
  py: 1,
  display: 'flex',
  alignItems: 'center',
  fontSize: 12.5,
  fontWeight: 600,
  color: 'text.secondary',
  bgcolor: alpha(giTokens.parchment, 0.035),
  borderBottom: `1px solid ${LINE}`,
} as const
const bodySx = {
  minWidth: 0,
  px: 1.25,
  py: 1.25,
  display: 'flex',
  alignItems: 'center',
  borderBottom: `1px solid ${RULE}`,
  fontSize: { xs: 12.5, sm: 14 },
  ...numSx,
} as const

/**
 * A sheet's body, the same on both tabs: a table of the members (one row each: who,
 * weapon, sets, artifacts or rolls; damage, share, field time, ER), the team's totals, then the
 * written rotation and what the result is
 */
export function SheetBody({
  onPicture,
  gearLabel,
  rows,
  total,
  rotationTime,
  pace,
  hasField,
  rotation: { turns, opener },
  notes,
  reveal,
}: {
  onPicture?: () => void
  gearLabel: string
  rows: SheetRowView[]
  total: number
  rotationTime?: number
  pace?: RotationPace
  hasField: boolean
  rotation: ShownRotation
  notes?: ReactNode
  reveal?: boolean
}) {
  const { t, i18n } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const figureHeads = [
    t('teamOpt.kqm.share.colDamage', 'Damage'),
    t('teamOpt.kqm.share.colShare', 'Share'),
    ...(hasField ? [t('teamOpt.kqm.share.colField', 'Field')] : []),
    'ER',
  ]
  return (
    <Box
      className="bento-full"
      sx={{
        ...bentoTileSx,
        ...(reveal && { ...bentoTileInSx, animationDelay: '120ms' }),
        p: { xs: 1.5, sm: 2.5 },
        containerType: 'inline-size',
        display: 'grid',
        // (one column the tile's width: a long team name truncates, not widens the page)
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 2,
      }}
    >
      <Box
        role="table"
        aria-label={t('teamOpt.sheet.table', 'Team damage')}
        sx={sheetTableSx(hasField)}
      >
        <Box role="row">
          <Box role="columnheader" className="sheet-team-head" sx={headSx}>
            {t('teamOpt.kqm.share.colTeam', 'Team')}
          </Box>
          {[
            t('teamOpt.sheet.colWeapon', 'Weapon'),
            t('teamOpt.sheet.colSets', 'Sets'),
            gearLabel,
          ].map((label) => (
            <Box
              key={label}
              role="columnheader"
              className="sheet-gear-col"
              sx={headSx}
            >
              {label}
            </Box>
          ))}
          {figureHeads.map((label) => (
            <Box
              key={label}
              role="columnheader"
              sx={{ ...headSx, justifyContent: 'flex-end' }}
            >
              {label}
            </Box>
          ))}
        </Box>
        {rows.map((row) => (
          <Box
            key={row.characterKey}
            role="row"
            aria-selected={!!row.selected}
            aria-description={row.pickTitle}
            onClick={row.onPick}
            sx={{
              cursor: row.onPick ? 'pointer' : 'default',
              '& > *': { transition: 'background-color .15s' },
              ...(row.selected
                ? { '& > *': { bgcolor: alpha(giTokens.parchment, 0.06) } }
                : row.onPick && {
                    '@media (hover: hover)': {
                      '&:hover > *': {
                        bgcolor: alpha(giTokens.parchment, 0.03),
                      },
                    },
                  }),
            }}
          >
            <Box
              role="cell"
              className="sheet-member"
              sx={{
                ...bodySx,
                flexDirection: 'column',
                alignItems: 'stretch',
                justifyContent: 'center',
                gap: 1,
                // (picked: a parchment edge)
                boxShadow: row.selected
                  ? `inset 3px 0 0 ${giTokens.parchment}`
                  : 'none',
              }}
            >
              <Box
                {...(row.onName && {
                  component: ButtonBase,
                  onClick: (e: MouseEvent) => {
                    e.stopPropagation()
                    row.onName?.()
                  },
                  title: t('teamOpt.result.viewStats', 'View stats'),
                })}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  alignSelf: 'flex-start',
                  maxWidth: '100%',
                  gap: 1,
                  borderRadius: 1,
                  justifyContent: 'flex-start',
                  ...(row.onName && {
                    '@media (hover: hover)': {
                      '&:hover .sheet-name': { textDecoration: 'underline' },
                    },
                    ...focusSx,
                  }),
                }}
              >
                <Box
                  component="img"
                  src={characterAsset(row.characterKey, 'icon', gender)}
                  alt=""
                  loading="lazy"
                  sx={{
                    width: 32,
                    height: 32,
                    flexShrink: 0,
                    borderRadius: '50%',
                    objectFit: 'cover',
                    bgcolor: alpha(giTokens.parchment, 0.06),
                    boxShadow: `0 0 0 1px ${giTokens.hairlineStrong}`,
                  }}
                />
                <Typography
                  component="span"
                  noWrap
                  className="sheet-name"
                  sx={{
                    minWidth: 0,
                    fontSize: { xs: 13, sm: 14 },
                    fontWeight: 700,
                    textUnderlineOffset: 3,
                  }}
                >
                  {row.levelBelowCap !== undefined && (
                    <Box
                      component="span"
                      sx={{
                        mr: 0.625,
                        fontSize: 12,
                        fontWeight: 700,
                        color:
                          row.levelBelowCap >= 80
                            ? 'warning.main'
                            : 'error.main',
                        ...numSx,
                      }}
                    >
                      {t('teamOpt.result.levelShort', 'Lv.')}{' '}
                      {row.levelBelowCap}
                    </Box>
                  )}
                  {row.constellation !== undefined && (
                    <Box
                      component="span"
                      sx={{
                        mr: 0.625,
                        fontSize: 12,
                        fontWeight: 650,
                        color: 'text.secondary',
                        ...numSx,
                      }}
                    >
                      C{row.constellation}
                    </Box>
                  )}
                  <CharacterName
                    characterKey={row.characterKey}
                    gender={gender}
                  />
                </Typography>
              </Box>
              <Box
                className="sheet-gear-inline"
                sx={{ display: 'grid', gap: 0.875, minWidth: 0 }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.25,
                    minWidth: 0,
                  }}
                >
                  {row.weapon}
                  {row.sets}
                </Box>
                {row.gear}
              </Box>
            </Box>
            <GearCell>{row.weapon}</GearCell>
            <GearCell>{row.sets}</GearCell>
            <GearCell>{row.gear}</GearCell>
            <Box
              role="cell"
              sx={{ ...bodySx, justifyContent: 'flex-end', fontWeight: 650 }}
            >
              {formatRateFull(row.damage, undefined, i18n?.language)}
            </Box>
            <Box
              role="cell"
              sx={{
                ...bodySx,
                flexDirection: 'column',
                alignItems: 'flex-end',
                justifyContent: 'center',
                gap: 0.625,
              }}
            >
              {`${siteDecimal(row.share * 100)}%`}
              <Box
                aria-hidden
                sx={{
                  width: 56,
                  height: 3,
                  borderRadius: 1,
                  overflow: 'hidden',
                  bgcolor: alpha(giTokens.parchment, 0.08),
                }}
              >
                <Box
                  sx={{
                    height: '100%',
                    width: `${Math.min(100, row.share * 100)}%`,
                    bgcolor: row.color,
                  }}
                />
              </Box>
            </Box>
            {hasField && (
              <Box
                role="cell"
                sx={{
                  ...bodySx,
                  justifyContent: 'flex-end',
                  color: 'text.secondary',
                }}
              >
                {row.field ?? '–'}
              </Box>
            )}
            <Box
              role="cell"
              sx={{
                ...bodySx,
                justifyContent: 'flex-end',
                ...(row.erShort && { color: 'warning.main', fontWeight: 650 }),
              }}
            >
              {row.er ?? '–'}
            </Box>
          </Box>
        ))}
        <SheetTotal
          label={t('teamOpt.kqm.share.total', 'Total')}
          value={formatRateFull(total, undefined, i18n?.language)}
          unit="DPR"
          span={hasField ? 3 : 2}
          last
        />
      </Box>
      {/* the rotation as written, and what the result is */}
      {(!!turns.length || notes || onPicture) && (
        <Box sx={{ display: 'grid', gap: 1.25, minWidth: 0 }}>
          {opener && <SheetTurns label={opener.label} turns={opener.turns} />}
          {!!turns.length && (
            <SheetTurns
              label={t('teamOpt.kqm.share.rotation', 'Rotation')}
              length={
                rotationTime
                  ? secondsText(
                      `${shownLength(rotationTime, pace)}`,
                      i18n?.language
                    )
                  : undefined
              }
              turns={turns}
            />
          )}
          {/* what the result is, and the sheet as a picture to share */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 1,
              minWidth: 0,
            }}
          >
            {notes && (
              <Typography
                component="div"
                sx={{
                  flex: 1,
                  minWidth: 0,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  columnGap: 0.75,
                  rowGap: 0.25,
                  fontSize: 12.5,
                  color: 'text.secondary',
                }}
              >
                {notes}
              </Typography>
            )}
            {onPicture && (
              <Button
                size="small"
                color="inherit"
                startIcon={<ImageOutlinedIcon sx={{ fontSize: 17 }} />}
                onClick={onPicture}
                sx={{
                  ml: 'auto',
                  flexShrink: 0,
                  color: 'text.secondary',
                  '&:hover': { color: 'text.primary' },
                }}
              >
                {t('teamOpt.sheet.pictureButton', 'Picture')}
              </Button>
            )}
          </Box>
        </Box>
      )}
    </Box>
  )
}

/** The written rotation, or its first one: its label (and length), then its members' turns */
function SheetTurns({
  label,
  length,
  turns,
}: {
  label: string
  length?: string
  turns: readonly string[]
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 0.75,
        rowGap: 0.75,
        minWidth: 0,
      }}
    >
      <Typography
        component="span"
        sx={{ ...headSx, p: 0, bgcolor: 'transparent', border: 0, mr: 0.75 }}
      >
        {label}
        {length && (
          <Box
            component="span"
            sx={{
              ml: 0.75,
              textTransform: 'none',
              letterSpacing: 0,
              fontSize: 12.5,
              fontWeight: 600,
              color: 'text.primary',
              ...numSx,
            }}
          >
            {length}
          </Box>
        )}
      </Typography>
      {turns.map((turn, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the turns in order (a member can come twice)
        <Fragment key={i}>
          {i > 0 && (
            <Box
              component="span"
              aria-hidden
              sx={{ color: 'text.disabled', fontSize: 13 }}
            >
              ›
            </Box>
          )}
          <Box
            component="span"
            sx={{
              px: 1.125,
              py: 0.375,
              borderRadius: '14px',
              fontSize: { xs: 12.5, sm: 13.5 },
              fontWeight: 600,
              bgcolor: alpha(giTokens.parchment, 0.05),
              boxShadow: `inset 0 0 0 1px ${RULE}`,
              minWidth: 0,
              overflowWrap: 'anywhere',
            }}
          >
            {turn}
          </Box>
        </Fragment>
      ))}
    </Box>
  )
}

/** A total row of the sheet: its label, the team's figure, its unit across the rest */
function SheetTotal({
  label,
  value,
  unit,
  span,
  last,
}: {
  label: ReactNode
  value: ReactNode
  unit: string
  span: number
  last?: boolean
}) {
  const cell = {
    ...bodySx,
    bgcolor: alpha(giTokens.parchment, 0.035),
    ...(last && { borderBottom: 0 }),
  } as const
  return (
    <Box role="row">
      <Box
        role="cell"
        className="sheet-label"
        sx={{ ...cell, fontWeight: 650, color: 'text.secondary' }}
      >
        {label}
      </Box>
      <Box
        role="cell"
        sx={{ ...cell, justifyContent: 'flex-end', fontWeight: 750 }}
      >
        {value}
      </Box>
      <Box
        role="cell"
        sx={{
          ...cell,
          gridColumn: `span ${span}`,
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '0.07em',
          color: 'text.secondary',
        }}
      >
        {unit}
      </Box>
    </Box>
  )
}

/**
 * A member's five artifacts in the sheet (a theorycraft build: its pieces as it sets them), each
 * with its main stat; the ones new to it (comparing) ringed with a dot
 */
function SheetPieces({
  member,
  build,
  compare,
  database,
}: {
  member: TeamOptMember | undefined
  build: TeamOptResult['builds'][CharacterKey]
  compare: boolean
  database: ReturnType<typeof useDatabase>
}) {
  const { t } = useTranslation('page_team')
  const tc =
    !build && member?.isTc
      ? database.buildTcs.get(member.loadoutDatum.buildTcId)
      : undefined
  const tcSet =
    tc &&
    !tc.directStats &&
    Object.keys(tc.artifact.sets).length > 0 &&
    tcPieces(tc.artifact)
  if (!build && !tcSet) return null
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'repeat(5, minmax(0, 32px))',
        gap: 0.5,
      }}
    >
      {allArtifactSlotKeys.map((slotKey) => {
        const id = build?.[slotKey]
        const artifact = tcSet
          ? tcSet[slotKey]
          : id
            ? database.arts.get(id)
            : undefined
        const isNew =
          compare && !!build && !!member && id !== member.artifactIds[slotKey]
        return (
          <Box key={slotKey} sx={{ minWidth: 0 }}>
            <Box
              sx={{
                position: 'relative',
                borderRadius: 1,
                outline: isNew ? `2px solid ${giTokens.signal}` : undefined,
                outlineOffset: 1,
              }}
            >
              {isNew && <NewDot />}
              <ArtifactCardPico
                artifactObj={artifact}
                slotKey={slotKey}
                hideMaxLevel
                hideMainStat
              />
            </Box>
            {artifact && (
              <Typography
                sx={{
                  ...pieceCaptionSx,
                  px: 0,
                  py: 0.25,
                  fontSize: 10,
                  letterSpacing: 0,
                  whiteSpace: 'nowrap',
                  overflow: 'visible',
                }}
              >
                {mainStatCaption(artifact.mainStatKey, t)}
              </Typography>
            )}
          </Box>
        )
      })}
    </Box>
  )
}

/** A member's weapon in the sheet: its icon, its name (one line) and refinement */
export function SheetWeapon({
  weapon,
  details,
}: {
  weapon: { key: WeaponKey; refinement: number }
  /** The weapon for its tooltip (its stats and passive), as the result tiles show it */
  details?: ICachedWeapon
}) {
  const item = (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
      <Box
        component="img"
        src={weaponAsset(weapon.key, true)}
        alt=""
        loading="lazy"
        sx={{ width: 32, height: 32, flexShrink: 0, objectFit: 'contain' }}
      />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component="span"
          noWrap
          sx={{
            display: 'block',
            fontSize: { xs: 12, sm: 13 },
            fontWeight: 600,
            lineHeight: 1.3,
          }}
        >
          <WeaponName weaponKey={weapon.key} />
        </Typography>
        <Typography
          component="span"
          sx={{
            display: 'block',
            fontSize: 11.5,
            lineHeight: 1.3,
            color: 'text.secondary',
            ...numSx,
          }}
        >
          R{weapon.refinement}
        </Typography>
      </Box>
    </Box>
  )
  return details ? (
    <BootstrapTooltip
      title={<WeaponDetails weapon={details} />}
      {...quickTooltipProps}
    >
      {item}
    </BootstrapTooltip>
  ) : (
    item
  )
}

/** A member's sets in the sheet as their icons, the piece count on each; the set's tooltip on hover */
export function SheetSets({ sets }: { sets: [ArtifactSetKey, number][] }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
      {sets.map(([key, n]) => (
        <ArtifactSetTooltip key={key} setKey={key} numInSet={n}>
          <Box
            sx={{ position: 'relative', width: 34, height: 34, flexShrink: 0 }}
          >
            <Box component="span" sx={visuallyHidden}>
              <ArtifactSetName setKey={key} />
            </Box>
            <Box
              component="img"
              src={artifactDefIcon(key)}
              alt=""
              loading="lazy"
              sx={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
            <Box
              component="span"
              aria-hidden
              sx={{
                position: 'absolute',
                right: -3,
                bottom: -3,
                minWidth: 17,
                height: 17,
                px: 0.375,
                borderRadius: 999,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 10.5,
                fontWeight: 700,
                color: 'text.primary',
                bgcolor: alpha('#000', 0.72),
                boxShadow: `0 0 0 1px ${alpha(giTokens.parchment, 0.18)}`,
                ...numSx,
              }}
            >
              {n >= 4 ? 4 : 2}
            </Box>
          </Box>
        </ArtifactSetTooltip>
      ))}
    </Box>
  )
}

/** A member's gear in its own column of the table (wide sheets) */
function GearCell({ children }: { children: ReactNode }) {
  return (
    <Box role="cell" className="sheet-gear-col" sx={bodySx}>
      {children}
    </Box>
  )
}

/**
 * The sheet's table: one row per member (rows are `display: contents`), then the totals. A phone:
 * each member's name and gear across the table (`.sheet-member`), their figures under it; wider:
 * the name and gear in the first column; wide: the gear in its three columns (`.sheet-gear-col`)
 */
function sheetTableSx(hasField: boolean) {
  const figures = hasField ? 4 : 3
  return {
    display: 'grid',
    minWidth: 0,
    borderRadius: '12px',
    border: `1px solid ${LINE}`,
    overflow: 'hidden',
    gridTemplateColumns: `repeat(${figures}, minmax(0, 1fr))`,
    '& [role="row"]': { display: 'contents' },
    '& .sheet-gear-col, & .sheet-team-head': { display: 'none' },
    '& .sheet-member, & .sheet-label': { gridColumn: '1 / -1' },
    // (a phone: the member's line and its figures read as one row)
    '& .sheet-member': { borderBottom: 'none', pb: 0.5 },
    '@container (min-width: 600px)': {
      gridTemplateColumns: `minmax(0, 1fr) repeat(${figures}, max-content)`,
      '& .sheet-team-head': { display: 'flex' },
      '& .sheet-member, & .sheet-label': { gridColumn: 'span 1' },
      '& .sheet-member': { borderBottom: `1px solid ${RULE}`, pb: 1.25 },
    },
    '@container (min-width: 900px)': {
      // (the member and gear as wide as they need; the figures share the rest evenly)
      gridTemplateColumns: [
        'minmax(150px, max-content)',
        'minmax(190px, max-content)',
        'max-content',
        'max-content',
        `repeat(${figures}, minmax(88px, 1fr))`,
      ].join(' '),
      '& .sheet-gear-col': { display: 'flex', px: 2 },
      '& .sheet-gear-inline': { display: 'none' },
      '& .sheet-label': { gridColumn: 'span 4' },
    },
  } as const
}

/**
 * The sheet as a picture to share (the KQM tab's team card): the members' faces, weapons and sets
 * beside their damage, the totals, the written rotation and what the result is
 */
export function SheetPictureDialog({
  teamId,
  members,
  result,
  details,
  runTeamOpt,
  rotationTime,
  enemy,
  onClose,
}: {
  teamId: string
  members: readonly TeamOptMember[]
  result: TeamOptResult
  details: ResultDetailsData | undefined
  runTeamOpt: TeamOpt
  rotationTime?: number
  enemy?: RunEnemy
  onClose: () => void
}) {
  const { t, i18n } = useTranslation([
    'page_team',
    'charNames_gen',
    'weaponNames_gen',
    'artifactNames_gen',
    'stygian',
    'sheet_gen',
  ])
  const { gender } = useDBMeta()
  const { team, names, rotation, rows, total, optimized, pace } = useSheetData({
    teamId,
    members,
    result,
    details,
    runTeamOpt,
    rotationTime,
  })
  const teamName = team?.name ?? ''
  const name = new Map(names.map((n) => [n.characterKey, n.name]))
  const data: KqmCardData = {
    name: teamName,
    members: rows.map((row) => ({
      ...kqmCardFace(row.characterKey, gender),
      name: name.get(row.characterKey) ?? row.characterKey,
      constellation: row.constellation ?? 0,
      ...(row.levelBelowCap && { level: levelText(row.levelBelowCap) }),
      weapon: row.weapon
        ? {
            name: t(`weaponNames_gen:${row.weapon.key}`),
            refinement: row.weapon.refinement,
            icon: weaponAsset(row.weapon.key, true),
          }
        : { name: '–', refinement: 1 },
      sets: row.sets.map(([key]) => ({
        name: t(`artifactNames_gen:${key}`),
        icon: artifactDefIcon(key),
      })),
      damage: formatRateFull(row.damage, undefined, i18n?.language),
      share: row.share,
      field: row.field,
      er: row.er ?? '–',
    })),
    total: formatRateFull(total, undefined, i18n?.language),
    dps: rotationTime
      ? formatRateFull(total, rotationTime, i18n?.language)
      : undefined,
    seconds: rotationTime
      ? t('page_team:teamOpt.kqm.share.seconds', {
          defaultValue: '{{seconds}}s rotation',
          seconds: shownLength(rotationTime, pace),
        })
      : undefined,
    rotations: cardRotations(
      rotation,
      rows.map(({ characterKey }) => ({
        characterKey,
        name: name.get(characterKey) ?? characterKey,
      })),
      t('page_team:teamOpt.kqm.share.rotation', 'Rotation')
    ),
    ...(enemy ? { enemy: enemyDetails(t as never, enemy) } : {}),
    notes: joinNotes([
      picturedGameMode(t as never, runTeamOpt.energyCalculator),
      optimized
        ? t(
            'page_team:teamOpt.sheet.notesOptimized',
            'Optimized with your artifacts'
          )
        : t('page_team:teamOpt.sheet.notesAsIs', 'Builds run as they are'),
      rotationTime
        ? firstRotationNote(t as unknown as TFunction, pace)
        : undefined,
    ]),
    beta: betaOf(
      rows.flatMap((row) => [
        row.characterKey,
        ...(row.weapon ? [row.weapon.key] : []),
        ...row.sets.map(([key]) => key),
      ])
    ).length
      ? BETA_LABEL
      : undefined,
    labels: {
      team: t('page_team:teamOpt.kqm.share.colTeam', 'Team'),
      damage: t('page_team:teamOpt.kqm.share.colDamage', 'Damage'),
      share: t('page_team:teamOpt.kqm.share.colShare', 'Share'),
      field: t('page_team:teamOpt.kqm.share.colField', 'Field'),
      er: 'ER',
      total: t('page_team:teamOpt.kqm.share.total', 'Total'),
      dpr: 'DPR',
      dps: 'DPS',
      enemy: t('page_team:teamOpt.kqm.share.enemy', 'Enemy'),
      notes: t('page_team:teamOpt.kqm.share.notes', 'Notes'),
      siteName: shareStamp(i18n?.language),
      member: t('page_team:teamOpt.kqm.share.colMember', 'Member'),
      weapon: t('page_team:teamOpt.kqm.share.colWeapon', 'Weapon'),
      sets: t('page_team:teamOpt.kqm.share.colSets', 'Artifacts'),
    },
  }
  // (drawn again only when what it shows changes, e.g. the members' ER once worked out)
  const key = JSON.stringify(data)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `data`
  const shown = useMemo(() => data, [key])
  return (
    <TeamPictureDialog
      use="picture-team"
      title={t('page_team:teamOpt.sheet.pictureTitle', 'Team sheet')}
      alt={t('page_team:teamOpt.sheet.pictureAlt', {
        defaultValue: 'The builds and rotation of {{team}}',
        team: teamName,
      })}
      kind="sheet"
      teamId={teamId}
      data={shown}
      onClose={onClose}
    />
  )
}
