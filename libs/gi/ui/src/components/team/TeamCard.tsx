import { useBoolState } from '@genshin-optimizer/common/react-util'
import {
  BootstrapTooltip,
  CardThemed,
  notePendingNavigation,
} from '@genshin-optimizer/common/ui'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
  ElementKey,
  MainStatKey,
} from '@genshin-optimizer/gi/consts'
import {
  charKeyToLocCharKey,
  charKeyToLocGenderedCharKey,
  getCharLevelString,
} from '@genshin-optimizer/gi/consts'
import type { ArtifactData, BuildTc, Team } from '@genshin-optimizer/gi/db'
import {
  useBuildTc,
  useCharacter,
  useDatabase,
  useDBMeta,
  useTeam,
  useTeamChar,
} from '@genshin-optimizer/gi/db-ui'
import { coreStats, getCharEle } from '@genshin-optimizer/gi/stats'
import { ElementIcon, StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import AddIcon from '@mui/icons-material/Add'
import BookmarkRoundedIcon from '@mui/icons-material/BookmarkRounded'
import CallSplitRoundedIcon from '@mui/icons-material/CallSplitRounded'
import DeleteForeverIcon from '@mui/icons-material/DeleteForever'
import ScienceIcon from '@mui/icons-material/Science'
import type { ButtonBaseProps } from '@mui/material'
import {
  alpha,
  Box,
  ButtonBase,
  IconButton,
  Skeleton,
  Tooltip,
  Typography,
} from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import type { ReactNode } from 'react'
import { Fragment, lazy, Suspense, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { iconAsset, kqmTheorycraftingEnabled } from '../../util'
import {
  ArtifactSetTooltip,
  ArtifactSlotName,
  quickTooltipProps,
} from '../artifact'
import { defaultLoadoutNumber, LoadoutName } from '../character/LoadoutName'
import { CharacterName } from '../character/Trans'
import { WeaponName } from '../weapon/WeaponTrans'
import { hasRotation } from './currentDps'
import { TeamOptimizeIcon, TheorycraftIcon } from './icons'
import {
  darkChip,
  memberCardSx,
  rarityBg,
  SetThumb,
  strip,
  tileRadius,
  WeaponThumb,
} from './itemTile'
import { partyMoveSx } from './MoveGrip'
import { type TeamCostPart, teamCost } from './teamCost'
import { useMemberDrag } from './useMemberDrag'

const TeamDelModal = lazy(() =>
  import('./TeamDelModal.js').then((m) => ({ default: m.TeamDelModal }))
)
const WeaponDetails = lazy(() =>
  import('../weapon/WeaponDetails.js').then((m) => ({
    default: m.WeaponDetails,
  }))
)

/**
 * A team at a glance: its name, then the party as the game shows it. Each member is an item-card
 * tile (rarity background, the large rounded top-right corner, a parchment level strip, element and
 * constellation), with its weapon and artifact sets on one row beneath and its main stats under
 * that. The loadout and build are in the tile's tooltip.
 */
const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumSignificantDigits: 3,
})
/** 277,552 → 278K */
const compactDps = (dps: number) => compact.format(dps)

const sameMembers = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join()

/**
 * A team's DPS as its last Team optimize result and its last KQM run found it, and with the builds
 * it had when it was last open; each while the team still has the members it was found with (a
 * rotation without a length: none)
 */
export function teamDps(
  database: ReturnType<typeof useDatabase>,
  teamId: string,
  members: readonly string[]
): { teamOpt?: number; kqm?: number; current?: number } {
  const dpsOf = (
    summary:
      | { total: number; rotationTime?: number; members: readonly string[] }
      | undefined
  ) =>
    summary?.rotationTime && sameMembers(summary.members, members)
      ? summary.total / summary.rotationTime
      : undefined
  return {
    teamOpt: dpsOf(database.teamOptResults.getSummary(teamId)),
    kqm: dpsOf(database.teamKqmResults.getSummary(teamId)),
    current: hasRotation(database, teamId)
      ? dpsOf(database.teamOptResults.getCurrent(teamId))
      : undefined,
  }
}

/** The characters in a team, in its order */
export const teamMemberKeys = (
  database: ReturnType<typeof useDatabase>,
  loadoutData: Team['loadoutData']
): CharacterKey[] =>
  loadoutData.flatMap((datum) => {
    const key =
      datum?.teamCharId && database.teamChars.get(datum.teamCharId)?.key
    return key ? [key] : []
  })

/**
 * A team card's height by its width: its tiles are square, the rest is of a fixed height (less
 * with the smaller gear of narrow tiles, `memberCardSx`)
 */
export function teamCardHeight(width: number) {
  const tile = (width - 32 - 30) / 4
  return tile + (tile > 128 ? 263 : tile > 114 ? 257 : 243)
}

/** A card with room for the team on one row (narrower, a list has one card a row anyway) */
const ROW_WIDTH = 1056
/** `teamCardHeight` of a card with `row` */
export const teamRowHeight = (width: number) =>
  width < ROW_WIDTH ? teamCardHeight(width) : 136

/** A link with a DPS says by its icon alone which optimizer it is (its name is still read out) */
export const teamLinkIconsSx = {
  '& [data-found] .team-link-label': visuallyHidden,
} as const

/**
 * What a card's foot leaves out where its links (each wider with a DPS) and its resonances do not
 * fit side by side: first the resonances' names, then the optimizers' beside a DPS
 */
function footFitSx({ teamOpt, kqm }: ReturnType<typeof teamDps>) {
  const all = 485 + 74 * [teamOpt, kqm].filter((v) => v !== undefined).length
  return {
    [`@container (max-width: ${all}px)`]: {
      '& .tm-res-name': { display: 'none' },
    },
    [`@container (max-width: ${all - 190}px)`]: teamLinkIconsSx,
  }
}

/** What stands small beside a team's name */
const chipSx = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 0.35,
  px: 0.75,
  height: 20,
  borderRadius: 999,
  border: `1px solid ${giTokens.hairline}`,
  bgcolor: alpha(giTokens.parchment, 0.04),
  color: 'text.secondary',
  fontSize: '0.7rem',
  fontWeight: 600,
  fontVariantNumeric: 'tabular-nums',
  flexShrink: 0,
} as const

/** The name and the optimizers on the left, then each member's tile with its gear beside it */
const rowSx = {
  [`@container team-card (min-width: ${ROW_WIDTH}px)`]: {
    '& .team-card-body': {
      display: 'grid',
      gridTemplateColumns: 'clamp(304px, 25.5cqw, 360px) minmax(0, 1fr)',
      gridTemplateRows: '1fr 1fr',
      columnGap: 1.5,
    },
    '& .team-card-head': { alignSelf: 'end', pt: 1, pb: 0.75, pr: 0 },
    '& .team-card-title': {
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: 0,
    },
    '& .team-card-description': { flex: '0 0 auto', maxWidth: '100%' },
    '& .team-card-foot': {
      gridArea: '2 / 1',
      alignSelf: 'start',
      pr: 0,
      pb: 1,
    },
    '& .team-card-party': { gridArea: '1 / 2 / 3 / 3', py: 1, pl: 0, pr: 1 },
    '& .tm-res-name': { display: 'none' },
    ...teamLinkIconsSx,
    // (four elements beside two DPS)
    '& .team-card-foot:has([data-resonance="ProtectiveCanopy"]) .team-link-unit':
      { display: 'none' },
    '& .team-member': {
      flexDirection: 'row',
      alignItems: 'center',
      pb: '6px',
    },
    '& .team-member-tile': { width: 74, flexShrink: 0 },
    '& .team-member-empty .team-member-tile': {
      width: '100%',
      alignSelf: 'stretch',
      justifyContent: 'center',
    },
    '& .team-member-empty .team-member-tile > :first-of-type': {
      aspectRatio: 'auto',
    },
    '& .team-member-empty .team-member-tile > :last-of-type': {
      display: 'none',
    },
    '& .team-member-gear': {
      pt: 0,
      pl: 1.25,
      minWidth: 0,
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      alignContent: 'center',
      columnGap: 1.25,
      rowGap: 0.75,
    },
    '& .tm-name': { width: '100%' },
    '& .tm-weapon': { width: 40, height: 40 },
    '& .tm-set': { width: 34, height: 34 },
    '& .tm-pair .tm-set': { width: 28, height: 28 },
    '& .tm-element': { width: 20, height: 20, fontSize: 13, top: 4, left: 4 },
    '& .tm-build': { width: 20, height: 20, fontSize: 13, top: 4, right: 4 },
    '& .tm-cons': {
      fontSize: '0.6875rem',
      lineHeight: '16px',
      px: 0.5,
      bottom: 4,
      right: 4,
    },
    '& .team-member-loading > *': { display: 'none' },
    '& .team-member-loading > :first-of-type': {
      display: 'block',
      aspectRatio: 'auto',
      height: '100%',
    },
  },
} as const

export function TeamCard({
  teamId,
  onClick,
  bgt,
  row = false,
  showCost = false,
  showCurrentDps = false,
  handle,
  onMoveMembers,
}: {
  teamId: string
  bgt?: 'light' | 'dark'
  /** On one row where it has the room */
  row?: boolean
  /** What it costs in limited 5★ copies, beside its name */
  showCost?: boolean
  /** Its DPS with its current builds beside its name (`working`: about to be, where it has none) */
  showCurrentDps?: boolean | 'working'
  /** Before the name: what moves the card in a list */
  handle?: ReactNode
  /** Its members can be moved: they are now in this order (false: they can't be) */
  onMoveMembers?: (members: string[]) => boolean
  onClick: (cid?: CharacterKey) => void
}) {
  const team = useTeam(teamId)!
  const { name, description, loadoutData } = team
  const database = useDatabase()
  const [showDel, onShowDel, onHideDel] = useBoolState()
  const [delMounted, setDelMounted] = useState(false)
  if (showDel && !delMounted) setDelMounted(true)
  const { t } = useTranslation(['page_team', 'page_teams'])
  const deleteLabel = t('page_team:teamSettings.deleteBtn')
  const memberKeys = teamMemberKeys(database, loadoutData)
  const { partyProps, cardProps, movable } = useMemberDrag({
    ids: loadoutData.map((datum) => datum?.teamCharId),
    onMove: onMoveMembers,
  })
  const parentTeam = team.versionOf
    ? database.teams.get(team.versionOf)
    : undefined
  const dps = teamDps(database, teamId, memberKeys)
  const cost =
    showCost && memberKeys.length ? teamCost(database, teamId) : undefined
  const versionCount = !parentTeam
    ? database.teams.keys.filter(
        (id) => id !== teamId && database.teams.get(id)?.versionOf === teamId
      ).length
    : 0

  return (
    <CardThemed
      bgt={bgt}
      data-team-card=""
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        containerType: 'inline-size',
        containerName: 'team-card',
        transition: 'outline-color 120ms ease',
        '&:hover, &:focus-within': { outlineColor: giTokens.hairlineStrong },
        // the delete action only shows where it is wanted (always on touch screens)
        '& .team-card-delete': { opacity: 0, transition: 'opacity 120ms ease' },
        '&:hover .team-card-delete, &:focus-within .team-card-delete': {
          opacity: 1,
        },
        '@media (hover: none)': { '& .team-card-delete': { opacity: 1 } },
        ...(row && rowSx),
      }}
    >
      <Box
        className="team-card-body"
        sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column' }}
      >
        {/* the team's name opens the team; its description after it */}
        <Box
          className="team-card-head"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            px: 2,
            pt: 1.5,
            pb: 1.25,
          }}
        >
          {handle}
          <ButtonBase
            onClick={() => onClick()}
            sx={{
              flexGrow: 1,
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              textAlign: 'left',
              borderRadius: 1,
              '&:hover .team-card-name': { color: giTokens.goldLight },
              '&.Mui-focusVisible': {
                outline: `2px solid ${giTokens.gold}`,
                outlineOffset: 2,
              },
            }}
          >
            <Box
              className="team-card-title"
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                maxWidth: '100%',
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                  minWidth: 0,
                  maxWidth: '100%',
                }}
              >
                <Typography
                  className="team-card-name"
                  component="span"
                  noWrap
                  sx={{
                    minWidth: 0,
                    fontWeight: 650,
                    fontSize: '1.125rem',
                    lineHeight: 1.35,
                    transition: 'color 120ms ease',
                  }}
                >
                  {name}
                </Typography>
                {parentTeam && (
                  <Tooltip
                    title={t('page_teams:card.versionOf', {
                      defaultValue: 'Version of {{name}}',
                      name: parentTeam.name,
                    })}
                  >
                    <Box component="span" sx={chipSx}>
                      <CallSplitRoundedIcon sx={{ fontSize: 12 }} />
                      {t('page_teams:card.versionBadge', 'Version')}
                    </Box>
                  </Tooltip>
                )}
                {versionCount > 0 && (
                  <Tooltip
                    title={t('page_teams:card.versionsCount', {
                      defaultValue: '{{count}} versions in KQM Theorycrafting',
                      count: versionCount,
                    })}
                  >
                    <Box component="span" sx={chipSx}>
                      <CallSplitRoundedIcon sx={{ fontSize: 12 }} />
                      {versionCount}
                    </Box>
                  </Tooltip>
                )}
                {showCurrentDps && !!memberKeys.length && (
                  <CurrentDps
                    dps={dps.current}
                    rotation={hasRotation(database, teamId)}
                    working={showCurrentDps === 'working'}
                  />
                )}
                {cost && (
                  <BootstrapTooltip
                    placement="top"
                    disableInteractive
                    title={<TeamCostParts parts={cost.parts} />}
                  >
                    <Box
                      component="span"
                      data-team-cost=""
                      sx={{ ...chipSx, color: 'text.primary' }}
                    >
                      {t('page_teams:card.cost', {
                        defaultValue: 'Cost {{cost}}',
                        cost: cost.total,
                      })}
                    </Box>
                  </BootstrapTooltip>
                )}
              </Box>
              {!!description && (
                <Typography
                  className="team-card-description"
                  component="span"
                  noWrap
                  title={description}
                  sx={{
                    flex: '1 9 auto',
                    minWidth: 0,
                    fontSize: '0.8125rem',
                    color: 'text.secondary',
                  }}
                >
                  {description}
                </Typography>
              )}
            </Box>
          </ButtonBase>
          {delMounted && (
            <Suspense fallback={null}>
              <TeamDelModal
                teamId={teamId}
                show={showDel}
                onHide={onHideDel}
                onDel={(): void => {}}
              />
            </Suspense>
          )}
          <Tooltip title={deleteLabel}>
            <IconButton
              className="team-card-delete"
              size="small"
              onClick={onShowDel}
              aria-label={deleteLabel}
              sx={{
                alignSelf: 'center',
                color: 'text.secondary',
                '&:hover': { color: 'error.main' },
              }}
            >
              <DeleteForeverIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
        {/* the party: member cards of one height, tiles aligned at the top */}
        <Box
          {...partyProps}
          className="team-card-party"
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            alignItems: 'stretch',
            flexGrow: 1,
            columnGap: 1.25,
            px: 2,
            pb: 2,
            ...partyMoveSx,
            // (a finger moves a member sideways: up and down still scrolls the page)
            ...(movable && { touchAction: 'pan-y pinch-zoom' }),
          }}
        >
          {loadoutData.map((loadoutDatum, i) => {
            const teamCharId = loadoutDatum?.teamCharId
            const characterKey =
              teamCharId && database.teamChars.get(teamCharId)?.key
            return characterKey ? (
              // (by the member, not the place: moved, it is the same card)
              <Suspense key={teamCharId} fallback={<MemberSkeleton />}>
                <Member
                  {...cardProps(teamCharId)}
                  movable={movable}
                  characterKey={characterKey}
                  teamId={teamId}
                  teamName={name}
                  teamCharId={teamCharId}
                  onClick={() => onClick(characterKey)}
                />
              </Suspense>
            ) : (
              <EmptySlot
                key={`${i}_empty`}
                label={t('page_teams:card.addMember', 'Add a member')}
                onClick={() => onClick()}
              />
            )
          })}
        </Box>
        {!!memberKeys.length && (
          <Box
            className="team-card-foot"
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
              px: 2,
              pb: 1.75,
              ...footFitSx(dps),
            }}
          >
            <TeamResonance characterKeys={memberKeys} />
            <TeamLinks teamId={teamId} dps={dps} />
          </Box>
        )}
      </Box>
    </CardThemed>
  )
}

/** A team's DPS with its current builds, or why there is none */
function CurrentDps({
  dps,
  rotation,
  working,
}: {
  dps: number | undefined
  rotation: boolean
  working: boolean
}) {
  const { t } = useTranslation('page_teams')
  if (dps === undefined && rotation && !working) return null
  const [text, tip] =
    dps !== undefined
      ? [
          t('card.currentDps', {
            defaultValue: 'Current {{dps}}',
            dps: compactDps(dps),
          }),
          t('card.currentDpsTip', 'DPS with the builds the team has now'),
        ]
      : rotation
        ? [t('card.currentDpsWorking', 'Current …'), undefined]
        : [
            t('card.noRotation', 'No rotation'),
            t(
              'card.noRotationTip',
              'Write its rotation in Team optimize to see its DPS'
            ),
          ]
  return (
    <Tooltip placement="top" title={tip}>
      <Box
        component="span"
        data-team-current-dps=""
        sx={{ ...chipSx, ...(dps !== undefined && { color: 'text.primary' }) }}
      >
        {text}
      </Box>
    </Tooltip>
  )
}

/** What a team's cost is made of: a line for each character and weapon that counts */
function TeamCostParts({ parts }: { parts: TeamCostPart[] }) {
  const { t } = useTranslation('page_teams')
  const { gender } = useDBMeta()
  return (
    <Suspense fallback={<Skeleton variant="text" width={160} />}>
      <Box sx={{ maxWidth: 260, py: 0.25, fontSize: '0.8125rem' }}>
        {t(
          'card.costTip',
          'Limited 5★ copies: 1 for each character or weapon, and 1 more for each constellation or refinement above the first'
        )}
        {!!parts.length && (
          <Box
            sx={{
              mt: 0.75,
              display: 'grid',
              gridTemplateColumns: '1fr auto',
              columnGap: 2,
              rowGap: 0.25,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {parts.map((part, i) => (
              <Fragment key={i}>
                <span>
                  {'character' in part ? (
                    <>
                      <CharacterName
                        characterKey={part.character}
                        gender={gender}
                      />{' '}
                      C{part.constellation}
                    </>
                  ) : (
                    <>
                      <WeaponName weaponKey={part.weapon} /> R{part.refinement}
                    </>
                  )}
                </span>
                <span>{part.copies}</span>
              </Fragment>
            ))}
          </Box>
        )}
      </Box>
    </Suspense>
  )
}

/** Straight to the team's optimizers, each with the DPS its last run found */
export function TeamLinks({
  teamId,
  dps,
  short,
  fill,
}: {
  teamId: string
  dps: ReturnType<typeof teamDps>
  /** For a line with little room: "Optimize" */
  short?: boolean
  /** On a phone, as wide as its row */
  fill?: boolean
}) {
  const { t } = useTranslation('page_teams')
  return (
    <Box
      sx={{
        ml: 'auto',
        display: 'flex',
        flexShrink: 0,
        ...(fill && {
          flexGrow: { xs: 1, sm: 0 },
          '& > a': { flexGrow: 1 },
        }),
        overflow: 'hidden',
        borderRadius: '10px',
        border: `1px solid ${giTokens.hairline}`,
        bgcolor: alpha(giTokens.parchment, 0.035),
      }}
    >
      <TeamLink
        to={`/teams/${teamId}/optimize`}
        icon={<TeamOptimizeIcon />}
        label={
          short
            ? t('card.optimize', 'Optimize')
            : t('card.teamOptimize', 'Team optimize')
        }
        dps={dps.teamOpt}
        tip={t('card.teamOptDps', 'Team optimize’s last result')}
      />
      {kqmTheorycraftingEnabled && (
        <TeamLink
          to={`/teams/${teamId}/kqm`}
          icon={<TheorycraftIcon />}
          label={t('card.kqmTab', 'KQM')}
          dps={dps.kqm}
          tip={t('card.kqmDps', 'KQM Theorycrafting’s last run')}
        />
      )}
    </Box>
  )
}

function TeamLink({
  to,
  icon,
  label,
  dps,
  tip,
}: {
  to: string
  icon: ReactNode
  label: string
  dps: number | undefined
  /** What its DPS is from */
  tip: string
}) {
  const { t } = useTranslation('page_teams')
  return (
    <ButtonBase
      component={RouterLink}
      to={to}
      onClick={() => notePendingNavigation()}
      data-found={dps !== undefined || undefined}
      sx={{
        position: 'relative',
        height: 32,
        px: 1.25,
        gap: 0.75,
        fontSize: '0.8125rem',
        fontWeight: 600,
        whiteSpace: 'nowrap',
        color: alpha(giTokens.parchment, 0.74),
        transition: 'color 120ms ease, background-color 120ms ease',
        '& + &': { borderLeft: `1px solid ${giTokens.hairlineStrong}` },
        '& .MuiSvgIcon-root': { fontSize: 16, flexShrink: 0, opacity: 0.85 },
        '&:hover': {
          color: giTokens.parchment,
          bgcolor: alpha(giTokens.parchment, 0.07),
        },
        '&.Mui-focusVisible': {
          outline: `2px solid ${giTokens.gold}`,
          outlineOffset: -2,
        },
      }}
    >
      {icon}
      <span className="team-link-label">{label}</span>
      {dps !== undefined && (
        <Tooltip title={tip}>
          <Box
            component="span"
            data-team-dps=""
            sx={{
              color: giTokens.parchment,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {compactDps(dps)}
            <span className="team-link-unit"> {t('card.dpsUnit', 'DPS')}</span>
          </Box>
        </Tooltip>
      )}
    </ButtonBase>
  )
}

const resonanceByElement: Partial<Record<ElementKey, string>> = {
  pyro: 'FerventFlames',
  hydro: 'SoothingWater',
  cryo: 'ShatteringIce',
  electro: 'HighVoltage',
  anemo: 'ImpetuousWinds',
  geo: 'EnduringRock',
  dendro: 'SprawlingGreenery',
}
/**
 * The party's elemental resonances (a full party of four): two of an element, or four different
 * elements (Protective Canopy), each with its effect as the tooltip.
 */
export function TeamResonance({
  characterKeys,
}: {
  characterKeys: CharacterKey[]
}) {
  const { t } = useTranslation('elementalResonance_gen')
  if (characterKeys.length < 4) return null
  const tally: Partial<Record<ElementKey, number>> = {}
  for (const key of characterKeys) {
    const ele = getCharEle(key)
    tally[ele] = (tally[ele] ?? 0) + 1
  }
  const elements = Object.keys(tally) as ElementKey[]
  const resonances: { key: string; elements: ElementKey[] }[] =
    elements.length >= 4
      ? [{ key: 'ProtectiveCanopy', elements }]
      : elements
          .filter((ele) => (tally[ele] ?? 0) >= 2 && resonanceByElement[ele])
          .map((ele) => ({
            key: resonanceByElement[ele]!,
            elements: [ele, ele],
          }))
  if (!resonances.length) return null
  return (
    <Box sx={{ display: 'flex', columnGap: 1.75, minWidth: 0 }}>
      {resonances.map(({ key, elements }) => {
        const single = new Set(elements).size === 1 ? elements[0] : undefined
        return (
          <BootstrapTooltip
            key={key}
            placement="top"
            disableInteractive
            {...quickTooltipProps}
            title={
              <Box sx={{ maxWidth: 280, py: 0.25 }}>
                <Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }}>
                  {t(`${key}.name`)}
                </Typography>
                <Typography
                  sx={{ mt: 0.5, fontSize: '0.8125rem', lineHeight: 1.5 }}
                >
                  {t(`${key}.desc`)}
                </Typography>
              </Box>
            }
          >
            <Box
              data-resonance={key}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.625,
                fontSize: '0.8125rem',
                fontWeight: 550,
                whiteSpace: 'nowrap',
                color: 'text.secondary',
                cursor: 'default',
              }}
            >
              <Box
                component="span"
                sx={{ display: 'flex', fontSize: 16, gap: '1px' }}
              >
                {(single ? [single] : elements).map((ele, i) => (
                  <Box
                    key={`${ele}${i}`}
                    component="span"
                    sx={(theme) => ({
                      display: 'flex',
                      color: theme.palette[ele].main,
                    })}
                  >
                    <ElementIcon
                      ele={ele}
                      iconProps={{ fontSize: 'inherit' }}
                    />
                  </Box>
                ))}
              </Box>
              <span className="tm-res-name">{t(`${key}.name`)}</span>
            </Box>
          </BootstrapTooltip>
        )
      })}
    </Box>
  )
}

function Member({
  characterKey,
  teamId,
  teamName,
  teamCharId,
  movable,
  onClick,
  ...props
}: {
  characterKey: CharacterKey
  teamId: string
  teamName: string
  teamCharId: string
  /** It can be dragged to another place: said in its tooltip */
  movable: boolean
  onClick: () => void
} & ButtonBaseProps) {
  const database = useDatabase()
  const character = useCharacter(characterKey)
  const { gender } = useDBMeta()
  const { t } = useTranslation(['page_team', 'page_teams', 'charNames_gen'])
  const { name: loadoutName } = useTeamChar(teamCharId)!
  const loadoutDatum = database.teams.getLoadoutDatum(teamId, teamCharId)!
  const buildTc = useBuildTc(
    loadoutDatum.buildType === 'tc' ? loadoutDatum.buildTcId : ''
  )
  // (as the team plays it: a theorycraft build can have levels of its own)
  const levels = buildTc?.character ?? character
  const buildName = database.teams.getActiveBuildName(loadoutDatum)
  const weapon = useMemo(
    () => database.teams.getLoadoutWeapon(loadoutDatum),
    [loadoutDatum, database]
  )
  const artifactData = useMemo(
    () => database.teams.getLoadoutArtifactData(loadoutDatum),
    [database, loadoutDatum]
  )
  const element = getCharEle(characterKey)
  const rarity = coreStats.char.data[charKeyToLocCharKey(characterKey)].rarity
  // a loadout keeps its default name ("Mitya Loadout") unless the user renamed it
  const customLoadout =
    defaultLoadoutNumber(loadoutName, characterKey) === undefined
  const sets = setsOf(artifactData)

  return (
    <ButtonBase
      {...props}
      className="team-member"
      data-member={characterKey}
      onClick={onClick}
      aria-label={t('page_teams:card.openMember', {
        defaultValue: 'Open {{name}} in {{team}}',
        name: t(
          `charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`
        ),
        team: teamName,
      })}
      sx={(theme) => memberCardSx(theme.palette[element].main)}
    >
      <BootstrapTooltip
        placement="top"
        disableInteractive
        {...quickTooltipProps}
        title={
          <MemberSummary
            characterKey={characterKey}
            levels={levels}
            loadoutName={loadoutName}
            buildName={buildName}
            movable={movable}
          />
        }
      >
        {/* the tile */}
        <Box
          className="team-member-tile"
          sx={{
            position: 'relative',
            borderRadius: tileRadius,
            overflow: 'hidden',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
          }}
        >
          <Box
            sx={{
              position: 'relative',
              aspectRatio: '1 / 1',
              background: rarityBg[rarity] ?? rarityBg[4],
            }}
          >
            <Box
              component="img"
              loading="lazy"
              alt=""
              src={iconAsset(characterKey, gender)}
              sx={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                objectPosition: 'bottom',
              }}
            />
            <Box
              aria-hidden
              className="tm-element"
              sx={(theme) => ({
                position: 'absolute',
                top: 6,
                left: 6,
                width: 28,
                height: 28,
                display: 'grid',
                placeItems: 'center',
                borderRadius: '50%',
                bgcolor: darkChip,
                color: theme.palette[element].main,
                fontSize: 19,
              })}
            >
              <ElementIcon ele={element} iconProps={{ fontSize: 'inherit' }} />
            </Box>
            {/* on a saved build, of its own gear or theorycraft (Equipped: no mark) */}
            {loadoutDatum.buildType !== 'equipped' && (
              <Box
                className="tm-build"
                role="img"
                aria-label={t('page_teams:card.onSaved', 'On a saved build')}
                sx={{
                  position: 'absolute',
                  top: 6,
                  right: 6,
                  width: 24,
                  height: 24,
                  display: 'grid',
                  placeItems: 'center',
                  borderRadius: '50%',
                  bgcolor: darkChip,
                  color:
                    loadoutDatum.buildType === 'real' ? '#7fb0ea' : '#c49bf0',
                  fontSize: 15,
                }}
              >
                {loadoutDatum.buildType === 'real' ? (
                  <BookmarkRoundedIcon fontSize="inherit" />
                ) : (
                  <ScienceIcon fontSize="inherit" />
                )}
              </Box>
            )}
            {levels && (
              <Box
                className="tm-cons"
                sx={{
                  position: 'absolute',
                  bottom: 6,
                  right: 6,
                  px: 0.75,
                  borderRadius: '10px',
                  bgcolor: darkChip,
                  color: giTokens.parchment,
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  lineHeight: '20px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                C{levels.constellation}
              </Box>
            )}
          </Box>
          {/* the element's colour between the art and the level */}
          <Box
            aria-hidden
            sx={(theme) => ({
              height: 3,
              bgcolor: theme.palette[element].main,
            })}
          />
          <Box
            sx={{
              bgcolor: strip.bg,
              color: strip.text,
              textAlign: 'center',
              fontSize: '0.8125rem',
              fontWeight: 700,
              lineHeight: `${strip.height}px`,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {levels
              ? t('page_teams:card.level', {
                  defaultValue: 'Lv. {{level}}',
                  level: levels.level,
                })
              : '—'}
          </Box>
        </Box>
      </BootstrapTooltip>
      {/* what the member brings */}
      <Box
        className="team-member-gear"
        sx={{
          pt: 1,
          px: 0.5,
          flexGrow: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
        }}
      >
        <Typography
          noWrap
          className="tm-name"
          sx={{ fontSize: '0.9375rem', fontWeight: 600, lineHeight: 1.3 }}
        >
          {customLoadout ? (
            <LoadoutName name={loadoutName} characterKey={characterKey} />
          ) : (
            <CharacterName characterKey={characterKey} gender={gender} />
          )}
        </Typography>
        <Box
          className="tm-gear"
          sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}
        >
          <BootstrapTooltip
            placement="top"
            disableInteractive
            {...quickTooltipProps}
            title={
              <Suspense
                fallback={
                  <Skeleton variant="rectangular" width={280} height={140} />
                }
              >
                <WeaponDetails weapon={weapon} />
              </Suspense>
            }
          >
            <Box data-weapon="">
              <WeaponThumb weapon={weapon} />
            </Box>
          </BootstrapTooltip>
          <Box
            className={sets.length > 1 ? 'tm-pair' : undefined}
            sx={{ display: 'flex' }}
          >
            {sets.map(([set, num]) => (
              <ArtifactSetTooltip key={set} setKey={set} numInSet={num}>
                <Box data-set="">
                  <SetThumb
                    set={set}
                    num={sets.length === 1 ? num : undefined}
                  />
                </Box>
              </ArtifactSetTooltip>
            ))}
          </Box>
        </Box>
        <MainStats mains={artifactData.mains} />
      </Box>
    </ButtonBase>
  )
}

/** The member's sets that count: 4-piece, or each 2-piece */
function setsOf({ setNum = {} }: ArtifactData): [ArtifactSetKey, 2 | 4][] {
  return Object.entries(setNum)
    .filter(([, num]) => num > 1)
    .map(([set, num]) => [set as ArtifactSetKey, num < 4 ? 2 : 4])
}

const mainSlots = ['sands', 'goblet', 'circlet'] as const
/** Sands, goblet and circlet main stats, as the game's stat icons, each with its name on hover */
function MainStats({ mains = {} }: { mains: ArtifactData['mains'] }) {
  const { t } = useTranslation('statKey_gen')
  return (
    <Box
      sx={{
        display: 'flex',
        gap: 0.5,
        minHeight: 28,
      }}
    >
      {mainSlots.map((slot) => {
        const statKey = mains?.[slot] as MainStatKey | undefined
        if (!statKey) return null
        return (
          <BootstrapTooltip
            key={slot}
            placement="top"
            disableInteractive
            {...quickTooltipProps}
            title={
              <Box sx={{ fontSize: '0.8125rem' }}>
                <Box component="span" sx={{ color: 'text.secondary' }}>
                  <ArtifactSlotName slotKey={slot as ArtifactSlotKey} />
                </Box>{' '}
                {t(statKey)}
              </Box>
            }
          >
            <Box
              className="tm-main"
              sx={{
                width: 28,
                height: 28,
                display: 'grid',
                placeItems: 'center',
                borderRadius: '8px',
                bgcolor: alpha(giTokens.parchment, 0.06),
                color: alpha(giTokens.parchment, 0.85),
                fontSize: 17,
              }}
            >
              <StatIcon statKey={statKey} iconProps={{ fontSize: 'inherit' }} />
            </Box>
          </BootstrapTooltip>
        )
      })}
    </Box>
  )
}

/** The tile's tooltip: who it is, level, constellation, talents, loadout and build */
function MemberSummary({
  characterKey,
  levels,
  loadoutName,
  buildName,
  movable,
}: {
  characterKey: CharacterKey
  levels: BuildTc['character'] | undefined
  loadoutName: string
  buildName: string
  movable: boolean
}) {
  const { t } = useTranslation('page_teams')
  const { gender } = useDBMeta()
  const row = (label: ReactNode, value: ReactNode) => (
    <Box sx={{ display: 'flex', gap: 1.5, fontSize: '0.8125rem' }}>
      <Box component="span" sx={{ color: 'text.secondary', minWidth: 64 }}>
        {label}
      </Box>
      <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Box>
    </Box>
  )
  return (
    <Box
      sx={{
        minWidth: 200,
        py: 0.25,
        display: 'flex',
        flexDirection: 'column',
        gap: 0.375,
      }}
    >
      <Typography sx={{ fontWeight: 650, fontSize: '0.9375rem', mb: 0.25 }}>
        <CharacterName characterKey={characterKey} gender={gender} />
      </Typography>
      {levels && (
        <>
          {row(
            t('card.levelLabel', 'Level'),
            `${getCharLevelString(levels.level, levels.ascension)}, C${levels.constellation}`
          )}
          {row(
            t('card.talents', 'Talents'),
            `${levels.talent.auto} / ${levels.talent.skill} / ${levels.talent.burst}`
          )}
        </>
      )}
      {row(
        t('card.loadout', 'Loadout'),
        <LoadoutName name={loadoutName} characterKey={characterKey} />
      )}
      {row(t('card.build', 'Build'), buildName)}
      {movable && (
        <Typography
          sx={{ mt: 0.25, fontSize: '0.75rem', color: 'text.secondary' }}
        >
          {t('card.moveMember', 'Drag to move in the team')}
        </Typography>
      )}
    </Box>
  )
}

function EmptySlot({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <ButtonBase
      className="team-member team-member-empty"
      onClick={onClick}
      aria-label={label}
      sx={{
        ...memberCardSx(giTokens.parchment),
        borderStyle: 'dashed',
        borderColor: giTokens.hairlineStrong,
        background: 'transparent',
      }}
    >
      <Box
        className="team-member-tile"
        sx={{
          borderRadius: tileRadius,
          color: 'text.secondary',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Box
          sx={{ aspectRatio: '1 / 1', display: 'grid', placeItems: 'center' }}
        >
          <AddIcon />
        </Box>
        <Box sx={{ height: strip.height + 3 }} />
      </Box>
    </ButtonBase>
  )
}

function MemberSkeleton() {
  return (
    <Box className="team-member-loading">
      <Skeleton
        variant="rectangular"
        sx={{
          aspectRatio: '1 / 1.2',
          height: 'auto',
          borderRadius: tileRadius,
        }}
      />
      <Skeleton variant="text" sx={{ mt: 1 }} />
      <Skeleton variant="text" width="60%" />
    </Box>
  )
}
