import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import { kqmSetsId } from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  TeamOptMemberOptions,
  TeamOptOption,
  TeamOptPick,
  TeamOptPicks,
  TeamOptPickView,
  TeamOptResult,
  TeamOptSession,
  TeamOptSetChoice,
} from '@genshin-optimizer/engine/optimizers/team'
import { teamOptSetKey } from '@genshin-optimizer/engine/optimizers/team'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { loggedFailure } from '@genshin-optimizer/gi/rotation-search'
import type { KqmSets } from '@genshin-optimizer/gi/solver'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import {
  ArtifactCardPico,
  bentoTileSx,
  CharacterName,
} from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import LeaderboardRoundedIcon from '@mui/icons-material/LeaderboardRounded'
import UndoIcon from '@mui/icons-material/Undo'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import {
  alpha,
  Box,
  Button,
  CircularProgress,
  LinearProgress,
  Tooltip,
  Typography,
} from '@mui/material'
import { startTransition, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AutoRankToggle } from './AutoRankToggle'
import { CopyRankingButton, SetLabel, WeaponLabel } from './KqmComparison'
import { type Live, useNewLive } from './livePick'
import { MemberAvatar } from './MemberAvatar'
import { workingSx } from './motion'
import { RankList, type RankOption } from './RankList'
import { RankPiecesButton } from './RankPieces'
import { slotNames } from './SlotsUnfilled'
import { numSx, quickSx, Segmented, smallLabelSx, tokens, type } from './ui'

// A session changes when the run or the live inputs behind the inspector change.
const worked = new WeakMap<
  () => Promise<TeamOptSession | undefined>,
  Map<string, TeamOptPickView & { rankings?: TeamOptMemberOptions }>
>()
const picksKey = (picks: TeamOptPicks, characterKey: CharacterKey) =>
  `${JSON.stringify(Object.entries(picks))}#${characterKey}`

/** A Team optimize option as the KQM tab's rankings show one */
type Ranked = RankOption & { option: TeamOptOption }

type Pieces = Partial<Record<ArtifactSlotKey, string | undefined>>

/** The slots `pieces` has another piece in than `shown` */
export const swappedSlots = (pieces: Pieces, shown: Pieces | undefined) =>
  allArtifactSlotKeys.filter((slotKey) => pieces[slotKey] !== shown?.[slotKey])

/**
 * The builds in the sets of the build shown, that build among them with the team's own figure: in
 * place of its row's estimate, or added where it is not one of the best
 */
export function withShownBuild<
  T extends { total: number; option: Pick<TeamOptOption, 'artifactIds'> },
>(rows: readonly T[], shown: T | undefined): T[] {
  const pieces = shown?.option.artifactIds
  return [
    ...(shown ? [shown] : []),
    ...rows.filter(
      ({ option: { artifactIds } }) =>
        !pieces || !artifactIds || swappedSlots(artifactIds, pieces).length > 0
    ),
  ].sort((a, b) => b.total - a.total)
}

function pickedSets({ set, setPair }: TeamOptSetChoice): KqmSets {
  const sets: KqmSets = {}
  if (set) sets[set as ArtifactSetKey] = 4
  for (const key of setPair ?? []) sets[key] = 2
  return sets
}

/**
 * The set rankings with the build the team has (found with any sets) among them, in place of the
 * row of the same sets, best first: the best is then the build the team has, not the best 4
 * pieces, and its figure the team's own, not that row's estimate
 */
export function withFoundBuild<T extends { total: number; sets: KqmSets }>(
  rows: readonly T[],
  found: T | undefined
): T[] {
  const own = found ? kqmSetsId(found.sets) : undefined
  return [
    ...(found ? [found] : []),
    ...rows.filter((row) => kqmSetsId(row.sets) !== own),
  ].sort((a, b) => b.total - a.total)
}

/**
 * Rows with the team shown in place of its own row's estimate (`total`: the team's figure), best
 * first. A row's figure is the run's ranking value scaled to the result's; the team shown is
 * played with its own gear, which can move it past rows it was ranked under
 */
export function withShownTotal<T extends { total: number }>(
  rows: readonly T[],
  shown: (row: T) => boolean,
  total: number | undefined
): T[] {
  return rows
    .map((row) => (total !== undefined && shown(row) ? { ...row, total } : row))
    .sort((a, b) => b.total - a.total)
}

/**
 * A member's equipment, as the KQM tab's inspector: pick a weapon or an artifact set (or both) and
 * its build is searched again from the inventory for it, teammates keeping the run's builds; the
 * page's figures follow. Beside it, the rankings under the pick: each weapon (with the set
 * picked), each set (with the weapon picked). Picks on several members add up.
 */
export function TeamOptInspector({
  characterKey,
  result,
  optionsRunning,
  onRank,
  session,
  picks,
  onPicks,
  view,
  onView,
  total: shownTeamTotal,
  rotationTime,
  preview,
  weaponsChosen,
}: {
  characterKey: CharacterKey
  /** The run's best team build */
  result: TeamOptResult
  /** Its first rankings are still being searched */
  optionsRunning: boolean
  onRank?: () => void
  session: () => Promise<TeamOptSession | undefined>
  picks: TeamOptPicks
  onPicks: (picks: TeamOptPicks) => void
  /** The team with the picks (undefined: the run's) */
  view?: TeamOptPickView
  /** `done`: its rankings are known too */
  onView: (view: TeamOptPickView | undefined, done: boolean) => void
  /** The team's damage shown, ahead of `onView`: a picked row's, until its team is worked out */
  total: Live<number | undefined>
  /** The result's rotation time: the rows' figures are over it */
  rotationTime?: number
  preview?: TeamOptResult
  /** The run chose weapons too (false: each member kept its own) */
  weaponsChosen?: boolean
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const own: TeamOptPick = { weaponId: result.weapons[characterKey] ?? '' }
  // (the team is opened to try gear on as the pointer comes in: the first pick finds it ready)
  const warmed = useRef<typeof session>()
  const warm = () => {
    if (warmed.current === session || optionsRunning) return
    warmed.current = session
    void session()
  }
  const none = !Object.keys(picks).length
  const key = picksKey(picks, characterKey)
  const pick = picks[characterKey] ?? {
    weaponId: (view?.weapons ?? result.weapons)[characterKey] ?? '',
  }
  // (the pick as just clicked: the lists show it at once, the team and rankings follow)
  const picked = useNewLive<TeamOptPick>(() => pick)
  const shownPick = useRef(pick)
  shownPick.current = pick
  // biome-ignore lint/correctness/useExhaustiveDependencies: picked elsewhere (a top build, Reset)
  useEffect(() => picked.set(pick), [key])
  // the lists a pick changes: a weapon's the sets, a set's the weapons
  const [updating, setUpdating] = useState({ weapons: true, sets: true })
  const [rankings, setRankings] = useState<TeamOptMemberOptions | undefined>(
    () =>
      none
        ? result.options?.[characterKey]
        : worked.get(session)?.get(key)?.rankings
  )
  const [pending, setPending] = useState<'figures' | 'rankings'>()
  // (the picks no build of which meets the minimums)
  const [outOfReach, setOutOfReach] = useState<string>()
  // (the artifact sets, or the builds in the sets shown)
  const [setsView, setSetsView] = useState<'sets' | 'pieces'>('sets')
  // (the picks' figures as soon as found: `view` follows in a transition, a render or more behind)
  const [figures, setFigures] = useState<{
    key: string
    view: TeamOptPickView
  }>()

  useEffect(() => {
    setOutOfReach(undefined)
    if (none) {
      onView(undefined, true)
      startTransition(() => {
        setRankings(result.options?.[characterKey])
        setPending(undefined)
      })
      return undefined
    }
    const cache = worked.get(session) ?? new Map()
    worked.set(session, cache)
    const remember = (
      view: TeamOptPickView & { rankings?: TeamOptMemberOptions }
    ) => {
      cache.set(key, view)
      if (cache.size > 32) cache.delete(cache.keys().next().value!)
    }
    const present = (
      next: TeamOptPickView,
      ranked: TeamOptMemberOptions | undefined
    ) => {
      // (another click since: this team is not the one picked any more)
      const latest = picked.get()
      onView(
        next,
        !!ranked &&
          (latest === shownPick.current ||
            picksKey({ [characterKey]: latest }, characterKey) ===
              picksKey({ [characterKey]: shownPick.current }, characterKey))
      )
      startTransition(() => {
        setFigures({ key, view: next })
        if (ranked) setRankings(ranked)
        setPending(ranked ? undefined : 'rankings')
      })
    }
    const hit = cache.get(key)
    if (hit) {
      present(hit, hit.rankings)
      if (hit.rankings) return undefined
    }
    let cancelled = false
    const failed = () => {
      setPending(undefined)
      shownTeamTotal.set(undefined)
      onView(undefined, true)
    }
    setPending(hit ? 'rankings' : 'figures')
    if (!hit) countUse('optimize-pick')
    session()
      .then(async (s) => {
        const found = await s?.pick(picks, characterKey, {
          isCancelled: () => cancelled,
          onFigures: (next) => {
            if (cancelled) return
            remember(next)
            present(next, undefined)
          },
        })
        if (cancelled) return
        if (!found) {
          if (s) setOutOfReach(key)
          return failed()
        }
        remember(found)
        present(found, found.rankings)
      })
      .catch((error) => {
        if (cancelled) return
        loggedFailure(error)
        failed()
      })
    return () => {
      cancelled = true
    }
  }, [
    key,
    none,
    result,
    characterKey,
    session,
    onView,
    picks,
    picked,
    shownTeamTotal,
  ])

  const choose = (
    next: TeamOptPick,
    kind?: 'weapons' | 'sets' | 'pieces',
    row?: RankOption
  ) => {
    const rest = { ...picks }
    const isResult =
      next.weaponId === own.weaponId &&
      !teamOptSetKey(next) &&
      (!next.artifactIds ||
        !swappedSlots(next.artifactIds, result.builds[characterKey]).length)
    if (isResult) delete rest[characterKey]
    else rest[characterKey] = next
    picked.set(next)
    shownTeamTotal.set(
      picksKey(rest, characterKey) === key && !pending
        ? undefined
        : isResult && !Object.keys(rest).length
          ? result.after.total
          : row?.total || undefined
    )
    startTransition(() => {
      setPending(Object.keys(rest).length ? 'figures' : undefined)
      setUpdating((last) => ({
        weapons: kind === 'sets' || !kind || (!!pending && last.weapons),
        sets: kind !== 'sets' || (!!pending && last.sets),
      }))
      onPicks(rest)
    })
  }
  // (as the KQM rankings show them: the team's damage, its weapon and sets)
  const ranked = (options: TeamOptOption[] | undefined): Ranked[] =>
    (options ?? []).flatMap((option) => {
      const weapon = database.weapons.get(option.weaponId)
      if (!weapon) return []
      const sets = pickedSets(option)
      if (!teamOptSetKey(option)) {
        const count: Record<string, number> = {}
        for (const id of Object.values(option.artifactIds ?? {})) {
          const setKey = id ? database.arts.get(id)?.setKey : undefined
          if (setKey) count[setKey] = (count[setKey] ?? 0) + 1
        }
        for (const [setKey, n] of Object.entries(count))
          if (n >= 2) sets[setKey as ArtifactSetKey] = n >= 4 ? 4 : 2
      }
      return [
        {
          option,
          weapon: {
            key: weapon.key as WeaponKey,
            refinement: weapon.refinement,
          },
          sets,
          // (the run's team value as shown: options ranked on its scale)
          total:
            rankings && Number.isFinite(option.value)
              ? (option.value / rankings.best) * result.after.total
              : 0,
          unmet: !!option.unmet || !option.artifactIds,
        },
      ]
    })
  // (a pick's play can be longer, a Sacrificial reset: its figure over the rows' time)
  const totalOf = ({
    after,
    rotationTime: time,
  }: Pick<TeamOptPickView, 'after' | 'rotationTime'>) =>
    rotationTime && time ? (after.total * rotationTime) / time : after.total
  const evaluated = none
    ? result
    : figures?.key === key
      ? figures.view
      : undefined
  const shownTotal =
    evaluated && evaluated.weapons[characterKey] === pick.weaponId
      ? totalOf(evaluated)
      : undefined
  const setKey = teamOptSetKey(pick)
  const weapons = withShownTotal(
    ranked(rankings?.weapons),
    ({ option }) => option.weaponId === pick.weaponId,
    shownTotal
  )
  const setRows = withShownTotal(
    ranked(rankings?.sets),
    ({ option }) => !!setKey && teamOptSetKey(option) === setKey,
    shownTotal
  )
  const found =
    rankings && !setKey
      ? ranked([
          {
            weaponId: pick.weaponId,
            artifactIds: (view ?? result).builds[characterKey] as
              | TeamOptOption['artifactIds']
              | undefined,
            value:
              (rankings.best * totalOf(view ?? result)) / result.after.total,
          },
        ])[0]
      : undefined
  const sets = withFoundBuild(setRows, found)
  // (`view` can still be the last pick's: the pieces of the team the figure is of)
  const shownPieces =
    pick.artifactIds ?? (evaluated ?? view ?? result).builds[characterKey]
  const [shownBuild] =
    rankings && evaluated && shownPieces
      ? ranked([
          {
            weaponId: pick.weaponId,
            artifactIds: shownPieces as TeamOptOption['artifactIds'],
            value: (rankings.best * totalOf(evaluated)) / result.after.total,
          },
        ])
      : []
  // (a piece deleted since the ranking: a build no more)
  const builds = withShownBuild(
    ranked(rankings?.sameSets).filter(({ option }) =>
      Object.values(option.artifactIds ?? {}).every(
        (id) => id && database.arts.get(id)
      )
    ),
    shownBuild
  )
  const isShownBuild = ({ option }: Ranked) =>
    !!option.artifactIds &&
    !swappedSlots(option.artifactIds, shownPieces).length
  const slotsText = (slots: ArtifactSlotKey[]) =>
    slots.map((slot) => t(`teamOpt.slot.${slot}`, slotNames[slot])).join(', ')
  const busy = !!pending || (!rankings && optionsRunning)
  // (a run's sets are ranked before its weapons: its weapons can still be on their way, or never
  // ranked when the ranking was stopped)
  const weaponsRanked =
    !none ||
    !result.rankedMembers ||
    result.rankedMembers.includes(characterKey)
  const weaponsPending = !weaponsRanked && optionsRunning
  const changed = !!picks[characterKey]
  const isUnmet =
    outOfReach === key ||
    !!(preview ?? view ?? result).after.shortfalls?.[characterKey]?.length

  /** A ranking: each row is the team with that weapon (or set) on this member */
  const column = (kind: 'weapons' | 'sets') => {
    const byPieces =
      kind === 'sets' && setsView === 'pieces' && !!rankings?.sameSets
    const options = kind === 'weapons' ? weapons : byPieces ? builds : sets
    const unranked = kind === 'weapons' && !weaponsRanked
    const working =
      (busy && (!rankings || !pending || updating[kind])) ||
      (kind === 'weapons' && weaponsPending)
    const selected = (o: Ranked, now: TeamOptPick) =>
      kind === 'weapons'
        ? o.option.weaponId === now.weaponId
        : byPieces
          ? now.artifactIds
            ? !!o.option.artifactIds &&
              !swappedSlots(o.option.artifactIds, now.artifactIds).length
            : isShownBuild(o)
          : teamOptSetKey(o.option) === teamOptSetKey(now)
    // (what the ranking found besides the pick: nothing, said why)
    const nothingElse =
      kind === 'weapons'
        ? weaponsChosen === false
          ? t(
              'teamOpt.inspect.ownWeaponOnly',
              'Only its own weapon was compared: turn on Weapons too in Optimize gear to compare others.'
            )
          : t(
              'teamOpt.inspect.noWeapons',
              'No other weapons were compared in this run: tick more in the run’s weapons.'
            )
        : byPieces
          ? t(
              'teamOpt.inspect.noPieces',
              'No other build of your free artifacts has these sets and meets its requirements.'
            )
          : t(
              'teamOpt.inspect.noSets',
              'No other artifact sets were compared: its allowed sets and your artifacts have no others.'
            )
    const noteSx = { ...type.label, fontWeight: 400, px: 0.5 }
    return (
      <Box
        component="section"
        aria-label={
          kind === 'weapons'
            ? t('teamOpt.kqm.rankWeapons', 'Weapons')
            : t('teamOpt.kqm.rankSets', 'Artifact sets')
        }
        sx={{ ...bentoTileSx, p: { xs: 1.25, sm: 1.5 }, minWidth: 0 }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 0.5,
            rowGap: 0.25,
            minHeight: 32,
            px: 0.5,
            mb: 0.5,
          }}
        >
          <Typography component="h4" sx={smallLabelSx}>
            {kind === 'weapons'
              ? t('teamOpt.kqm.rankWeapons', 'Weapons')
              : t('teamOpt.kqm.rankSets', 'Artifact sets')}
          </Typography>
          {kind === 'weapons' && (
            <InfoTooltipInline
              title={t(
                'teamOpt.inspect.compareTip',
                'Choose a set to re-rank weapons, or a weapon to re-rank sets. Its artifacts are searched again from your inventory. Teammates keep the builds from this run.'
              )}
            />
          )}
          {kind === 'sets' && !!rankings?.sameSets && (
            <Box sx={{ ml: 0.75 }}>
              <Segmented
                size="small"
                aria-label={t('teamOpt.inspect.compareBy', 'Compare')}
                value={setsView}
                onChange={setSetsView}
                options={[
                  {
                    value: 'sets',
                    label: t('teamOpt.inspect.bySets', 'Sets'),
                    tip: t(
                      'teamOpt.inspect.bySetsTip',
                      'The best build in each artifact set'
                    ),
                  },
                  {
                    value: 'pieces',
                    label: t('teamOpt.inspect.byPieces', 'Pieces'),
                    tip: t(
                      'teamOpt.inspect.byPiecesTip',
                      'The next best builds with the same sets and weapon'
                    ),
                  },
                ]}
              />
            </Box>
          )}
          <Box sx={{ flex: 1 }} />
          {options.length > 0 && (
            <CopyRankingButton
              options={options}
              kind={kind}
              rotationTime={rotationTime}
              detail={
                byPieces
                  ? (o) =>
                      slotsText(
                        swappedSlots(o.option.artifactIds ?? {}, shownPieces)
                      )
                  : undefined
              }
            />
          )}
        </Box>
        {/* (a thin line while the rankings update) */}
        <Box sx={{ height: 2, mb: 0.5 }}>
          {working && (
            <LinearProgress
              aria-label={t(
                'teamOpt.kqm.updatingRankings',
                'Updating rankings'
              )}
              sx={{ height: 2, borderRadius: 1 }}
            />
          )}
        </Box>
        {!options.length && !busy ? (
          <Typography sx={{ ...noteSx, py: 1.5 }}>
            {unranked
              ? weaponsPending
                ? t('teamOpt.inspect.rankingWeapons', 'Ranking weapons…')
                : t(
                    'teamOpt.inspect.weaponsNotRanked',
                    'Weapons not ranked: the ranking stopped before them.'
                  )
              : nothingElse}
          </Typography>
        ) : (
          <Box
            sx={{
              borderRadius: '12px',
              ...(working && workingSx),
            }}
          >
            <RankList
              options={options}
              rotationTime={rotationTime}
              live={picked}
              selected={selected}
              onSelect={(o) => {
                const now = picked.get()
                choose(
                  kind === 'weapons'
                    ? {
                        weaponId: o.option.weaponId,
                        set: now.set,
                        setPair: now.setPair,
                      }
                    : byPieces
                      ? { ...now, artifactIds: o.option.artifactIds }
                      : {
                          weaponId: now.weaponId,
                          set: o.option.set,
                          setPair: o.option.setPair,
                        },
                  byPieces ? 'pieces' : kind,
                  o
                )
              }}
              disabled={false}
              rowKey={
                byPieces
                  ? (o) => Object.values(o.option.artifactIds ?? {}).join()
                  : undefined
              }
              preview={(o) =>
                o.option.artifactIds && (
                  <RankPiecesButton
                    pieces={o.option.artifactIds}
                    shown={(view ?? result).builds[characterKey]}
                  />
                )
              }
              label={(o, note) => {
                const weapon = database.weapons.get(o.option.weaponId)
                const swapped =
                  byPieces && o.option.artifactIds
                    ? swappedSlots(o.option.artifactIds, shownPieces)
                    : []
                return kind === 'weapons' && weapon ? (
                  <WeaponLabel weapon={weapon} note={note} />
                ) : swapped.length ? (
                  <>
                    <SwappedPieces
                      pieces={o.option.artifactIds!}
                      slots={swapped}
                      text={slotsText(swapped)}
                    />
                    {note}
                  </>
                ) : (
                  <SetLabel sets={o.sets} note={note} />
                )
              }}
            />
          </Box>
        )}
        {!busy &&
          !unranked &&
          !!options.length &&
          options.every((o) => selected(o, pick)) && (
            <Typography sx={{ ...noteSx, pt: 1 }}>{nothingElse}</Typography>
          )}
      </Box>
    )
  }

  return (
    <Box
      component="section"
      aria-label={t('teamOpt.kqm.compareEquipment', 'Compare equipment')}
      onPointerEnter={warm}
      sx={{
        scrollMarginTop: 88,
        containerType: 'inline-size',
        display: 'grid',
        gap: 1.5,
      }}
    >
      {/* whose weapons and sets are ranked below (a ranking's row picks them for it) */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          minWidth: 0,
          px: 0.5,
        }}
      >
        <MemberAvatar characterKey={characterKey} size={36} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            component="h3"
            noWrap
            sx={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.015em' }}
          >
            <CharacterName characterKey={characterKey} gender={gender} />
          </Typography>
        </Box>
        {changed && (
          <Button
            size="small"
            variant="text"
            color="inherit"
            startIcon={<UndoIcon sx={{ fontSize: 16 }} />}
            onClick={() => choose(own)}
            sx={{ color: 'text.secondary', ...quickSx }}
          >
            {t('teamOpt.kqm.resetShort', 'Reset')}
          </Button>
        )}
      </Box>
      {(!!view?.teammatesEr?.length || isUnmet) && (
        <Box sx={{ display: 'grid', gap: 0.75, px: 0.5, mt: -0.75 }}>
          {!!view?.teammatesEr?.length && (
            <Tooltip
              arrow
              title={t(
                'teamOpt.kqm.teammatesErHelp',
                'The Energy Recharge the teammates need with this pick, and before it: its energy (Favonius particles, a weapon’s or set’s energy) changes theirs, and their artifacts are searched again'
              )}
            >
              <Box
                sx={{
                  cursor: 'help',
                  display: 'flex',
                  flexWrap: 'wrap',
                  columnGap: 2,
                  rowGap: 0.25,
                  alignItems: 'baseline',
                  width: 'fit-content',
                  maxWidth: '100%',
                }}
              >
                <Typography
                  sx={{
                    fontSize: 12.5,
                    fontWeight: 500,
                    color: 'text.secondary',
                  }}
                >
                  {t('teamOpt.kqm.teammatesEr', 'Teammates’ ER required')}
                </Typography>
                {view.teammatesEr.map(({ characterKey: ck, from, to }) => (
                  <Box
                    key={ck}
                    sx={{
                      display: 'flex',
                      gap: 0.75,
                      color: 'text.secondary',
                      fontSize: 12.5,
                      ...numSx,
                    }}
                  >
                    <CharacterName characterKey={ck} gender={gender} />
                    <span>
                      {from.toFixed(1)}% →{' '}
                      <Box
                        component="span"
                        sx={{
                          fontWeight: 600,
                          color: to < from ? 'success.main' : 'warning.main',
                        }}
                      >
                        {to.toFixed(1)}%
                      </Box>
                    </span>
                  </Box>
                ))}
              </Box>
            </Tooltip>
          )}
          {isUnmet && (
            <Typography
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                color: 'warning.main',
                fontSize: 12.5,
              }}
            >
              <WarningAmberRoundedIcon sx={{ fontSize: 16 }} />
              {t('teamOpt.kqm.requirementsUnmet', 'Requirements unmet')}
            </Typography>
          )}
        </Box>
      )}

      {/* the rankings: weapons and sets side by side (one under the other when narrow) */}
      {rankings ? (
        <>
          <Box
            aria-busy={busy}
            sx={{
              display: 'grid',
              gap: 1.5,
              alignItems: 'start',
              '@container (min-width: 900px)': {
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              },
            }}
          >
            {column('weapons')}
            {column('sets')}
          </Box>
          <Typography sx={{ ...type.label, px: 0.5, mt: -0.5 }}>
            {t(
              'teamOpt.inspect.estimates',
              'Rows are estimates from this run’s play of the rotation. The picked row is played with its own gear, as the team above, and can move up or down.'
            )}
          </Typography>
        </>
      ) : (
        <Box
          aria-busy={busy}
          sx={{
            ...bentoTileSx,
            minHeight: 120,
            px: { xs: 2, sm: 2.5 },
            py: 2.25,
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            alignItems: { xs: 'flex-start', sm: 'center' },
            justifyContent: 'space-between',
            gap: 2,
            backgroundImage: `radial-gradient(420px 180px at 0% 0%, ${alpha(giTokens.parchment, 0.06)}, transparent 70%)`,
          }}
        >
          {busy ? (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <CircularProgress
                size={20}
                thickness={4.5}
                sx={{ color: 'text.primary', flexShrink: 0 }}
              />
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
                  {t('teamOpt.kqm.updatingRankings', 'Updating rankings')}
                </Typography>
                <Typography sx={{ ...type.label, mt: 0.25 }}>
                  {t(
                    'teamOpt.inspect.rankingWait',
                    'Searching alternative weapons and artifact sets from your inventory…'
                  )}
                </Typography>
              </Box>
            </Box>
          ) : onRank ? (
            <>
              <Box sx={{ minWidth: 0 }}>
                <Typography component="span" sx={smallLabelSx}>
                  {t('teamOpt.kqm.rankings', 'Equipment rankings')}
                </Typography>
                <Typography
                  sx={{
                    mt: 0.5,
                    fontSize: 17,
                    fontWeight: 700,
                    letterSpacing: '-0.01em',
                  }}
                >
                  {t(
                    'teamOpt.inspect.rankTitle',
                    'Rank weapons & artifact sets'
                  )}
                </Typography>
                <Typography
                  sx={{
                    ...type.label,
                    mt: 0.5,
                    lineHeight: 1.45,
                    maxWidth: 460,
                  }}
                >
                  {t(
                    'teamOpt.inspect.rankBody',
                    'Compare alternative weapons and artifact sets from your inventory while teammates keep their builds.'
                  )}
                </Typography>
              </Box>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 1.25,
                  flexShrink: 0,
                }}
              >
                <AutoRankToggle onTurnOn={onRank} />
                <Button
                  size="small"
                  variant="contained"
                  onClick={onRank}
                  startIcon={<LeaderboardRoundedIcon sx={{ fontSize: 16 }} />}
                  sx={{
                    ...giCtaSx,
                    flexShrink: 0,
                    minHeight: 34,
                    px: 1.75,
                    borderRadius: tokens.radius.control,
                    fontSize: 13,
                  }}
                >
                  {t('teamOpt.result.rankEquipment', 'Rank equipment')}
                </Button>
              </Box>
            </>
          ) : (
            <Typography sx={type.label}>
              {t(
                'teamOpt.inspect.rankStale',
                'Run Team optimize again to rank equipment for these settings.'
              )}
            </Typography>
          )}
        </Box>
      )}
    </Box>
  )
}

/** What a build has in place of the one shown: its pieces, and their slots by name */
function SwappedPieces({
  pieces,
  slots,
  text,
}: {
  pieces: Pieces
  slots: ArtifactSlotKey[]
  text: string
}) {
  const database = useDatabase()
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 1,
        rowGap: 0.5,
        minWidth: 0,
      }}
    >
      <Box sx={{ display: 'flex', gap: 0.5, flexShrink: 0 }}>
        {slots.map((slotKey) => (
          <Box
            key={slotKey}
            sx={{ width: 34, borderRadius: 1, overflow: 'hidden' }}
          >
            <ArtifactCardPico
              artifactObj={database.arts.get(pieces[slotKey] ?? '')}
              slotKey={slotKey}
              hideMaxLevel
              hideMainStat
            />
          </Box>
        ))}
      </Box>
      <Typography component="span" sx={{ fontSize: 13, minWidth: 0 }}>
        {text}
      </Typography>
    </Box>
  )
}
