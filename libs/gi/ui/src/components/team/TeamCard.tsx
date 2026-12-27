import { useBoolState } from '@genshin-optimizer/common/react-util'
import {
  BootstrapTooltip,
  notePendingNavigation,
  useTips,
} from '@genshin-optimizer/common/ui'
import { artifactDefIcon, weaponAsset } from '@genshin-optimizer/gi/assets'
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
import type { ArtifactData, LoadoutDatum, Team } from '@genshin-optimizer/gi/db'
import {
  useBuildTc,
  useCharacter,
  useDatabase,
  useDBMeta,
  useTeam,
  useTeamChar,
} from '@genshin-optimizer/gi/db-ui'
import {
  coreStats,
  getCharEle,
  weaponHasRefinement,
} from '@genshin-optimizer/gi/stats'
import { ElementIcon, StatIcon } from '@genshin-optimizer/gi/svgicons'
import AddIcon from '@mui/icons-material/Add'
import BookmarkRoundedIcon from '@mui/icons-material/BookmarkRounded'
import CallSplitRoundedIcon from '@mui/icons-material/CallSplitRounded'
import DeleteForeverIcon from '@mui/icons-material/DeleteForever'
import DriveFileRenameOutlineRoundedIcon from '@mui/icons-material/DriveFileRenameOutlineRounded'
import ScienceIcon from '@mui/icons-material/Science'
import { Box, Skeleton, styled, Tooltip, Typography } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import type { HTMLAttributes, ReactNode } from 'react'
import {
  Fragment,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { iconAsset, kqmTheorycraftingEnabled } from '../../util'
import { ArtifactSetTooltipContent, ArtifactSlotName } from '../artifact'
import { defaultLoadoutNumber, LoadoutName } from '../character/LoadoutName'
import { CharacterName } from '../character/Trans'
import { oncePerTheme } from '../gear/GearCard'
import { WeaponName } from '../weapon/WeaponTrans'
import { hasRotation } from './currentDps'
import { TeamOptimizeIcon, TheorycraftIcon } from './icons'
import { tileRadius } from './itemTile'
import { RenameField } from './RenameField'
import {
  ROW_WIDTH,
  teamCardStyles,
  teamLinksStyles,
  teamResonanceStyles,
} from './teamCardStyles'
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
    // (reads the team's settings, which are left packed until needed)
    get current() {
      return hasRotation(database, teamId)
        ? dpsOf(database.teamOptResults.getCurrent(teamId))
        : undefined
    },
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

/** `teamCardHeight` of a card with `row` */
export const teamRowHeight = (width: number) =>
  width < ROW_WIDTH ? teamCardHeight(width) : 136

/** A link with a DPS says by its icon alone which optimizer it is (its name is still read out) */
export const teamLinkIconsSx = {
  '& [data-found] .team-link-label': visuallyHidden,
} as const

const TeamCardRoot = styled('div')(oncePerTheme(teamCardStyles))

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
  const renameLabel = t('page_teams:card.rename', 'Rename')
  const [rename, setRename] = useState<'open' | 'endedByKey'>()
  const pen = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (rename === 'endedByKey') pen.current?.focus()
  }, [rename])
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

  const tips = useTips({
    parts: '[data-tip]',
    contentOf: (part) => (
      <TeamTip teamId={teamId} movable={movable} part={part.dataset['tip']!} />
    ),
    touch: true,
  })

  return (
    <TeamCardRoot data-team-card="" data-bgt={bgt} data-row={row || undefined}>
      <div className="team-card-body">
        {/* the team's name opens the team; its description after it */}
        <div className="team-card-head">
          {handle}
          {rename === 'open' && (
            <RenameField
              name={name}
              label={t('page_team:team.name')}
              onDone={(name, byKey) => {
                if (name) database.teams.set(teamId, { name })
                setRename(byKey ? 'endedByKey' : undefined)
              }}
              sx={{ fontSize: '1.125rem', fontWeight: 650 }}
            />
          )}
          <button
            type="button"
            className="team-card-open"
            hidden={rename === 'open'}
            onClick={() => onClick()}
          >
            <span className="team-card-title">
              <span className="team-card-names">
                <span className="team-card-name">{name}</span>
                {parentTeam && (
                  <Tooltip
                    title={t('page_teams:card.versionOf', {
                      defaultValue: 'Variant of {{name}}',
                      name: parentTeam.name,
                    })}
                  >
                    <span className="team-card-chip">
                      <CallSplitRoundedIcon />
                      {t('page_teams:card.versionBadge', 'Variant')}
                    </span>
                  </Tooltip>
                )}
                {versionCount > 0 && (
                  <Tooltip
                    title={t('page_teams:card.versionsCount', {
                      defaultValue_one:
                        '{{count}} variant in KQM Theorycrafting',
                      defaultValue_other:
                        '{{count}} variants in KQM Theorycrafting',
                      count: versionCount,
                    })}
                  >
                    <span className="team-card-chip">
                      <CallSplitRoundedIcon />
                      {versionCount}
                    </span>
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
                    <span className="team-card-chip" data-team-cost="">
                      {t('page_teams:card.cost', {
                        defaultValue: 'Cost {{cost}}',
                        cost: cost.total,
                      })}
                    </span>
                  </BootstrapTooltip>
                )}
              </span>
              {!!description && (
                <span className="team-card-description" title={description}>
                  {description}
                </span>
              )}
            </span>
          </button>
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
          {rename !== 'open' && (
            <button
              ref={pen}
              type="button"
              className="team-card-action"
              onClick={() => setRename('open')}
              title={renameLabel}
              aria-label={renameLabel}
            >
              <DriveFileRenameOutlineRoundedIcon />
            </button>
          )}
          <button
            type="button"
            className="team-card-action"
            data-danger=""
            onClick={onShowDel}
            title={deleteLabel}
            aria-label={deleteLabel}
          >
            <DeleteForeverIcon />
          </button>
        </div>
        <div
          {...partyProps}
          {...tips.on}
          className="team-card-party"
          data-movable={movable || undefined}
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
                  characterKey={characterKey}
                  teamId={teamId}
                  teamName={name}
                  teamCharId={teamCharId}
                  onClick={() => onClick(characterKey)}
                />
              </Suspense>
            ) : (
              <button
                key={`${i}_empty`}
                type="button"
                className="team-member team-member-empty"
                onClick={() => onClick()}
                aria-label={t('page_teams:card.addMember', 'Add a member')}
              >
                <span className="team-member-tile">
                  <span>
                    <AddIcon />
                  </span>
                  <span />
                </span>
              </button>
            )
          })}
        </div>
        {!!memberKeys.length && (
          <div
            className="team-card-foot"
            data-dps={
              [dps.teamOpt, dps.kqm].filter((v) => v !== undefined).length
            }
          >
            <TeamResonance characterKeys={memberKeys} />
            <TeamLinks teamId={teamId} dps={dps} />
          </div>
        )}
        {tips.element}
      </div>
    </TeamCardRoot>
  )
}

/** What a part of the card (its `data-tip`) is about */
function TeamTip({
  teamId,
  movable,
  part,
}: {
  teamId: string
  movable: boolean
  part: string
}) {
  const database = useDatabase()
  const { t } = useTranslation('statKey_gen')
  const [kind, key, more] = part.split(':')
  if (kind === 'set')
    return (
      <ArtifactSetTooltipContent
        setKey={key as ArtifactSetKey}
        numInSet={+more}
      />
    )
  if (kind === 'main')
    return (
      <Box sx={{ fontSize: '0.8125rem' }}>
        <Box component="span" sx={{ color: 'text.secondary' }}>
          <ArtifactSlotName slotKey={key as ArtifactSlotKey} />
        </Box>{' '}
        {t(more)}
      </Box>
    )
  const datum = database.teams.getLoadoutDatum(teamId, key)
  if (!datum) return null
  return kind === 'weapon' ? (
    <Suspense
      fallback={<Skeleton variant="rectangular" width={280} height={140} />}
    >
      <WeaponDetails weapon={database.teams.getLoadoutWeapon(datum)} />
    </Suspense>
  ) : (
    <MemberSummary teamId={teamId} teamCharId={key} movable={movable} />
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
      <span
        className="team-card-chip"
        data-team-current-dps={dps === undefined ? '' : 'found'}
      >
        {text}
      </span>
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

const TeamLinksRoot = styled('div')(oncePerTheme(teamLinksStyles))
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
  const tips = useTips({
    parts: '[data-team-dps]',
    contentOf: (part) => part.dataset['teamDps'],
    touch: true,
  })
  const link = (
    page: string,
    icon: ReactNode,
    label: string,
    dps: number | undefined,
    from: string
  ) => (
    <RouterLink
      to={`/teams/${teamId}/${page}`}
      onClick={() => notePendingNavigation()}
      data-found={dps !== undefined || undefined}
    >
      {icon}
      <span className="team-link-label">{label}</span>
      {dps !== undefined && (
        <span data-team-dps={from}>
          {compactDps(dps)}
          <span className="team-link-unit"> {t('card.dpsUnit', 'DPS')}</span>
        </span>
      )}
    </RouterLink>
  )
  return (
    <TeamLinksRoot {...tips.on} data-fill={fill || undefined}>
      {link(
        'optimize',
        <TeamOptimizeIcon />,
        short
          ? t('card.optimize', 'Optimize')
          : t('card.teamOptimize', 'Team optimize'),
        dps.teamOpt,
        t('card.teamOptDps', 'Team optimize’s last result')
      )}
      {kqmTheorycraftingEnabled &&
        link(
          'kqm',
          <TheorycraftIcon />,
          t('card.kqmTab', 'KQM'),
          dps.kqm,
          t('card.kqmDps', 'KQM Theorycrafting’s last run')
        )}
      {tips.element}
    </TeamLinksRoot>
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
const TeamResonanceRoot = styled('div')(oncePerTheme(teamResonanceStyles))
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
  const tips = useTips({
    parts: '[data-resonance]',
    contentOf: (part) => {
      const key = part.dataset['resonance']
      return (
        <Box sx={{ maxWidth: 280, py: 0.25 }}>
          <Typography sx={{ fontSize: '0.875rem', fontWeight: 600 }}>
            {t(`${key}.name`)}
          </Typography>
          <Typography sx={{ mt: 0.5, fontSize: '0.8125rem', lineHeight: 1.5 }}>
            {t(`${key}.desc`)}
          </Typography>
        </Box>
      )
    },
    touch: true,
  })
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
    <TeamResonanceRoot {...tips.on}>
      {resonances.map(({ key, elements }) => (
        <div key={key} data-resonance={key}>
          <span className="tm-res-elements">
            {[...new Set(elements)].map((ele) => (
              <span key={ele} data-element={ele}>
                <ElementIcon ele={ele} iconProps={{ fontSize: 'inherit' }} />
              </span>
            ))}
          </span>
          <span className="tm-res-name">{t(`${key}.name`)}</span>
        </div>
      ))}
      {tips.element}
    </TeamResonanceRoot>
  )
}

function Member({
  characterKey,
  teamId,
  teamName,
  teamCharId,
  ...props
}: {
  characterKey: CharacterKey
  teamId: string
  teamName: string
  teamCharId: string
} & HTMLAttributes<HTMLButtonElement>) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { t } = useTranslation(['page_team', 'page_teams', 'charNames_gen'])
  const { name: loadoutName } = useTeamChar(teamCharId)!
  const loadoutDatum = database.teams.getLoadoutDatum(teamId, teamCharId)!
  const { buildType } = loadoutDatum
  const levels = useMemberLevels(characterKey, loadoutDatum)
  const weapon = useMemo(
    () => database.teams.getLoadoutWeapon(loadoutDatum),
    [loadoutDatum, database]
  )
  const artifactData = useMemo(
    () => database.teams.getLoadoutArtifactData(loadoutDatum),
    [database, loadoutDatum]
  )
  const element = getCharEle(characterKey)
  // a loadout keeps its default name ("Mitya Loadout") unless the user renamed it
  const customLoadout =
    defaultLoadoutNumber(loadoutName, characterKey) === undefined
  const sets = setsOf(artifactData)

  return (
    <button
      {...props}
      type="button"
      className="team-member"
      data-member={characterKey}
      data-element={element}
      aria-label={t('page_teams:card.openMember', {
        defaultValue: 'Open {{name}} in {{team}}',
        name: t(
          `charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`
        ),
        team: teamName,
      })}
    >
      <span className="team-member-tile" data-tip={`member:${teamCharId}`}>
        <span
          className="tm-picture"
          data-rarity={
            coreStats.char.data[charKeyToLocCharKey(characterKey)].rarity
          }
        >
          <img loading="lazy" alt="" src={iconAsset(characterKey, gender)} />
          <span aria-hidden className="tm-element">
            <ElementIcon ele={element} iconProps={{ fontSize: 'inherit' }} />
          </span>
          {/* on a saved build, of its own gear or theorycraft (Equipped: no mark) */}
          {buildType !== 'equipped' && (
            <span
              className="tm-build"
              data-build={buildType}
              role="img"
              aria-label={t('page_teams:card.onSaved', 'On a saved build')}
            >
              {buildType === 'real' ? (
                <BookmarkRoundedIcon fontSize="inherit" />
              ) : (
                <ScienceIcon fontSize="inherit" />
              )}
            </span>
          )}
          {levels && <span className="tm-cons">C{levels.constellation}</span>}
        </span>
        <span aria-hidden className="tm-line" />
        <span className="tm-level">
          {levels
            ? t('page_teams:card.level', {
                defaultValue: 'Lv. {{level}}',
                level: levels.level,
              })
            : '—'}
        </span>
      </span>
      <span className="team-member-gear">
        <span className="tm-name">
          {customLoadout ? (
            loadoutName
          ) : (
            <CharacterName characterKey={characterKey} gender={gender} />
          )}
        </span>
        <span className="tm-gear">
          <span
            className="tm-weapon"
            data-weapon=""
            data-rarity={coreStats.weapon.data[weapon.key]?.rarity ?? 1}
            data-tip={`weapon:${teamCharId}`}
          >
            <img
              loading="lazy"
              alt=""
              src={weaponAsset(weapon.key, weapon.ascension >= 2)}
            />
            {weaponHasRefinement(weapon.key) && (
              <span className="tm-badge">R{weapon.refinement}</span>
            )}
          </span>
          <span className={sets.length > 1 ? 'tm-sets tm-pair' : 'tm-sets'}>
            {sets.map(([set, num]) => (
              <span
                key={set}
                className="tm-set"
                data-set=""
                data-tip={`set:${set}:${num}`}
              >
                <img loading="lazy" alt="" src={artifactDefIcon(set)} />
                {/* (a 2+2 pair needs no count) */}
                {sets.length === 1 && <span className="tm-badge">{num}</span>}
              </span>
            ))}
          </span>
        </span>
        {/* sands, goblet and circlet, as the game's stat icons */}
        <span className="tm-mains">
          {mainSlots.map((slot) => {
            const statKey = artifactData.mains?.[slot] as
              | MainStatKey
              | undefined
            return (
              statKey && (
                <span
                  key={slot}
                  className="tm-main"
                  data-tip={`main:${slot}:${statKey}`}
                >
                  <StatIcon
                    statKey={statKey}
                    iconProps={{ fontSize: 'inherit' }}
                  />
                </span>
              )
            )
          })}
        </span>
      </span>
    </button>
  )
}

/** As the team plays the character: a theorycraft build can have levels of its own */
function useMemberLevels(
  characterKey: CharacterKey,
  { buildType, buildTcId }: LoadoutDatum
) {
  const character = useCharacter(characterKey)
  const buildTc = useBuildTc(buildType === 'tc' ? buildTcId : '')
  return buildTc?.character ?? character
}

/** The member's sets that count: 4-piece, or each 2-piece */
function setsOf({ setNum = {} }: ArtifactData): [ArtifactSetKey, 2 | 4][] {
  return Object.entries(setNum)
    .filter(([, num]) => num > 1)
    .map(([set, num]) => [set as ArtifactSetKey, num < 4 ? 2 : 4])
}

const mainSlots = ['sands', 'goblet', 'circlet'] as const

/** The tile's tooltip: who it is, level, constellation, talents, loadout and build */
function MemberSummary({
  teamId,
  teamCharId,
  movable,
}: {
  teamId: string
  teamCharId: string
  /** It can be dragged to another place */
  movable: boolean
}) {
  const { t } = useTranslation('page_teams')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { name: loadoutName, key: characterKey } = useTeamChar(teamCharId)!
  const datum = database.teams.getLoadoutDatum(teamId, teamCharId)!
  const levels = useMemberLevels(characterKey, datum)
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
      {row(t('card.build', 'Build'), database.teams.getActiveBuildName(datum))}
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
