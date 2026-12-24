import { useBoolState } from '@genshin-optimizer/common/react-util'
import { BootstrapTooltip, CardThemed } from '@genshin-optimizer/common/ui'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
  ElementKey,
  MainStatKey,
} from '@genshin-optimizer/gi/consts'
import {
  charKeyToLocCharKey,
  getCharLevelString,
} from '@genshin-optimizer/gi/consts'
import type { ArtifactData, Team } from '@genshin-optimizer/gi/db'
import {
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
import {
  alpha,
  Box,
  ButtonBase,
  IconButton,
  Skeleton,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { Fragment, lazy, Suspense, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { iconAsset } from '../../util'
import {
  ArtifactSetTooltip,
  ArtifactSlotName,
  quickTooltipProps,
} from '../artifact'
import { defaultLoadoutNumber, LoadoutName } from '../character/LoadoutName'
import { CharacterName } from '../character/Trans'
import { WeaponName } from '../weapon/WeaponTrans'
import {
  darkChip,
  memberCardSx,
  rarityBg,
  SetThumb,
  strip,
  tileRadius,
  WeaponThumb,
} from './itemTile'
import { type TeamCostPart, teamCost } from './teamCost'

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
 * A team's DPS as its last Team optimize result and its last KQM run found it, each while the
 * team still has the members it ran with (a run without a rotation's length: none)
 */
export function teamDps(
  database: ReturnType<typeof useDatabase>,
  teamId: string,
  members: readonly string[]
): { teamOpt?: number; kqm?: number } {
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

/** A card wide enough for one row: the name and DPS on the left, each member's tile beside its gear */
const rowCard = '@container team-card (min-width: 1056px)'

export function TeamCard({
  teamId,
  onClick,
  bgt,
  row = false,
  showCost = false,
  handle,
}: {
  teamId: string
  bgt?: 'light' | 'dark'
  /** On one row where it is wide enough */
  row?: boolean
  /** Its cost in limited 5★ copies beside its DPS */
  showCost?: boolean
  /** Before the name: what moves the card in a list */
  handle?: ReactNode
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
        ...(row && {
          [rowCard]: {
            '& .team-card-body': { flexDirection: 'row', alignItems: 'center' },
            '& .team-card-head': { width: 300, flexShrink: 0, py: 1.5, pr: 0 },
            '& .team-card-party': { flexGrow: 1, minWidth: 0, py: 1.25 },
            '& .tm-res-name': { display: 'none' },
            '& [data-member]': {
              flexDirection: 'row',
              alignItems: 'center',
              pb: '6px',
            },
            '& .team-member-tile': { width: 76, flexShrink: 0 },
            '& .team-member-gear': {
              pt: 0,
              pl: 1.25,
              minWidth: 0,
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'center',
              rowGap: 0.75,
              columnGap: 1.5,
            },
            '& .team-member-name': { width: '100%' },
            '& .tm-element': {
              width: 20,
              height: 20,
              fontSize: 13,
              top: 4,
              left: 4,
            },
            '& .tm-build': {
              width: 18,
              height: 18,
              fontSize: 12,
              top: 4,
              right: 4,
            },
            '& .tm-cons': {
              fontSize: '0.6875rem',
              lineHeight: '16px',
              px: 0.5,
              bottom: 4,
              right: 4,
            },
          },
        }),
        // a narrow team card: resonances as icons only
        '@container (max-width: 440px)': {
          '& .tm-res-name': { display: 'none' },
        },
        '&:hover, &:focus-within': { outlineColor: giTokens.hairlineStrong },
        // the delete action only shows where it is wanted (always on touch screens)
        '& .team-card-delete': { opacity: 0, transition: 'opacity 120ms ease' },
        '&:hover .team-card-delete, &:focus-within .team-card-delete': {
          opacity: 1,
        },
        '@media (hover: none)': { '& .team-card-delete': { opacity: 1 } },
      }}
    >
      <Box
        className="team-card-body"
        sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column' }}
      >
        {/* the team's name opens the team; its description sits under it */}
        <Box
          className="team-card-head"
          sx={{
            display: 'flex',
            alignItems: 'flex-start',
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
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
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
                  <Box
                    component="span"
                    sx={{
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
                      flexShrink: 0,
                    }}
                  >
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
                  <Box
                    component="span"
                    sx={{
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
                    }}
                  >
                    <CallSplitRoundedIcon sx={{ fontSize: 12 }} />
                    {versionCount}
                  </Box>
                </Tooltip>
              )}
            </Box>
            {(dps.teamOpt !== undefined || dps.kqm !== undefined || cost) && (
              <Typography
                component="span"
                data-team-dps=""
                sx={{
                  fontSize: '0.8125rem',
                  color: 'text.secondary',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {dps.teamOpt !== undefined && (
                  <Tooltip
                    title={t(
                      'page_teams:card.teamOptDps',
                      'Team optimize’s last result'
                    )}
                  >
                    <Box
                      component="span"
                      sx={{ color: 'text.primary', fontWeight: 600 }}
                    >
                      {t('page_teams:card.dps', {
                        defaultValue: '{{dps}} DPS',
                        dps: compactDps(dps.teamOpt),
                      })}
                    </Box>
                  </Tooltip>
                )}
                {dps.teamOpt !== undefined && dps.kqm !== undefined && ' · '}
                {dps.kqm !== undefined && (
                  <Tooltip
                    title={t(
                      'page_teams:card.kqmDps',
                      'KQM Theorycrafting’s last run'
                    )}
                  >
                    <span>
                      {t('page_teams:card.kqm', {
                        defaultValue: 'KQM {{dps}}',
                        dps: compactDps(dps.kqm),
                      })}
                    </span>
                  </Tooltip>
                )}
                {cost && (dps.teamOpt ?? dps.kqm) !== undefined && ' · '}
                {cost && (
                  <Tooltip title={<TeamCostParts parts={cost.parts} />}>
                    <Box
                      component="span"
                      data-team-cost=""
                      sx={{ color: 'text.primary', fontWeight: 600 }}
                    >
                      {t('page_teams:card.cost', {
                        defaultValue: 'Cost {{cost}}',
                        cost: cost.total,
                      })}
                    </Box>
                  </Tooltip>
                )}
              </Typography>
            )}
            {!!description && (
              <Typography
                component="span"
                noWrap
                title={description}
                sx={{
                  maxWidth: '100%',
                  fontSize: '0.8125rem',
                  color: 'text.secondary',
                }}
              >
                {description}
              </Typography>
            )}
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
          <TeamResonance characterKeys={memberKeys} />
        </Box>
        {/* the party: member cards of one height, tiles aligned at the top */}
        <Box
          className="team-card-party"
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            alignItems: 'stretch',
            columnGap: 1.25,
            px: 2,
            pb: 2,
          }}
        >
          {loadoutData.map((loadoutDatum, i) => {
            const teamCharId = loadoutDatum?.teamCharId
            const characterKey =
              teamCharId && database.teamChars.get(teamCharId)?.key
            return characterKey ? (
              <Suspense
                key={`${i}_${teamCharId}`}
                fallback={<MemberSkeleton />}
              >
                <Member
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
      </Box>
    </CardThemed>
  )
}

/** What a team's cost is made of, one line for each character and weapon that counts */
function TeamCostParts({ parts }: { parts: TeamCostPart[] }) {
  const { t } = useTranslation('page_teams')
  const { gender } = useDBMeta()
  return (
    <Suspense fallback={<Skeleton variant="text" width={160} />}>
      <Box sx={{ maxWidth: 240, py: 0.25 }}>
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
 * elements (Protective Canopy). Each is a chip in its element's colour; its effect is the tooltip.
 */
function TeamResonance({ characterKeys }: { characterKeys: CharacterKey[] }) {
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
    <Box
      sx={{
        display: 'flex',
        gap: 0.5,
        flexShrink: 0,
        alignSelf: 'center',
      }}
    >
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
              sx={(theme) => {
                const color = single
                  ? theme.palette[single].main
                  : giTokens.parchment
                return {
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  height: 26,
                  px: 0.875,
                  borderRadius: '13px',
                  bgcolor: alpha(color, 0.12),
                  border: `1px solid ${alpha(color, 0.28)}`,
                  color: single ? color : giTokens.parchment,
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  cursor: 'default',
                }
              }}
            >
              <Box
                component="span"
                sx={{ display: 'flex', fontSize: 14, gap: '1px' }}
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
  onClick,
}: {
  characterKey: CharacterKey
  teamId: string
  teamName: string
  teamCharId: string
  onClick: () => void
}) {
  const database = useDatabase()
  const character = useCharacter(characterKey)
  const { gender } = useDBMeta()
  const { t } = useTranslation(['page_team', 'page_teams', 'charNames_gen'])
  const { name: loadoutName } = useTeamChar(teamCharId)!
  const loadoutDatum = database.teams.getLoadoutDatum(teamId, teamCharId)!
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
  const customLoadout = defaultLoadoutNumber(loadoutName, characterKey) !== 0
  const sets = setsOf(artifactData)

  return (
    <ButtonBase
      data-member={characterKey}
      onClick={onClick}
      aria-label={t('page_teams:card.openMember', {
        defaultValue: 'Open {{name}} in {{team}}',
        name: t(`charNames_gen:${characterKey}`),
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
            loadoutName={loadoutName}
            buildName={buildName}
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
            {character && (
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
                C{character.constellation}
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
            {character
              ? t('page_teams:card.level', {
                  defaultValue: 'Lv. {{level}}',
                  level: character.level,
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
          className="team-member-name"
          noWrap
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
          {/* a 2+2 pair overlaps a little, so it fits beside the weapon */}
          <Box
            className="tm-sets"
            sx={{ display: 'flex', '& > * + *': { ml: '-8px' } }}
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
  loadoutName,
  buildName,
}: {
  characterKey: CharacterKey
  loadoutName: string
  buildName: string
}) {
  const { t } = useTranslation('page_teams')
  const { gender } = useDBMeta()
  const character = useCharacter(characterKey)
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
      {character && (
        <>
          {row(
            t('card.levelLabel', 'Level'),
            `${getCharLevelString(character.level, character.ascension)}, C${character.constellation}`
          )}
          {row(
            t('card.talents', 'Talents'),
            `${character.talent.auto} / ${character.talent.skill} / ${character.talent.burst}`
          )}
        </>
      )}
      {row(
        t('card.loadout', 'Loadout'),
        <LoadoutName name={loadoutName} characterKey={characterKey} />
      )}
      {row(t('card.build', 'Build'), buildName)}
    </Box>
  )
}

function EmptySlot({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <ButtonBase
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
    <Box>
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
