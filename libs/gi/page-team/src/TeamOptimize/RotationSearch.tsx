import { CardThemed, ModalWrapper } from '@genshin-optimizer/common/ui'
import type { FightEnemy, FightTeam } from '@genshin-optimizer/engine/fight'
import type {
  RotationCandidate,
  RotationEditKinds,
  RotationScore,
  RotationSearchProgress,
  RotationSearchResult,
  RotationSearchStage,
} from '@genshin-optimizer/engine/optimizers/rotation'
import {
  allRotationEdits,
  candidateRank,
  energyFits,
  erCaps,
  erCostOf,
  fightObjective,
  handSetCadence,
  heldWeapons,
  openerPlan,
  plansFirst,
  RECENT_SHOWN,
  rotationGuard,
  rotationSearchPlayer,
  searchOpeners,
  searchRotations,
  stepOrders,
} from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  FrameData,
  RotationMember,
  RotationTimingSettings,
  RotationWordStep,
} from '@genshin-optimizer/engine/sim'
import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { RunAttackState } from '@genshin-optimizer/engine/team'
import { tabStartsWithoutEnergy } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { useNumWorkers } from '@genshin-optimizer/gi/ui'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded'
import HourglassEmptyRoundedIcon from '@mui/icons-material/HourglassEmptyRounded'
import StopCircleOutlinedIcon from '@mui/icons-material/StopCircleOutlined'
import {
  Alert,
  alpha,
  Box,
  Button,
  ButtonBase,
  Tooltip,
  Typography,
} from '@mui/material'
import type { TFunction } from 'i18next'
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { formatDamage } from './format'
import { DialogHead } from './OptionTile'
import { CandidateRow, candidateListSx } from './RotationCandidateRow'
import { SearchSettingsPane, SearchSetup } from './RotationSearchPanes'
import {
  type FightScoreOf,
  RECENT_MS,
  RecentTried,
  type RecentTry,
  RotationView,
  reducedMotion,
  useListMotion,
  YourOpenerFound,
} from './RotationSearchRows'
import {
  type FoundOpener,
  type FullSearchStage,
  fullRotationSearch,
  type KeptOpener,
  templateSeeds,
} from './rotationSearchFull'
import {
  type SearchFrom,
  useRemembered,
  useSearchMemory,
} from './rotationSearchMemory'
import {
  kqmSearchSource,
  type RotationSearchBase,
  type RotationSearchSource,
  teamSearchSource,
} from './rotationSearchSource'
import { kqmRotationId, useRotationSettings } from './rotationStore'
import { kqmRollGains } from './TeamSensitivity'
import { focusSx, hairline, insetSx, numSx, quickSx, tokens, type } from './ui'
import { yieldToPage } from './yieldToPage'

/** The fight against the tab's enemy shown: what a search scores rotations' clear times with */
export interface SearchFight {
  enemy: FightEnemy
  team: FightTeam
}

/** Portion of a Quick search budget an opener search gets, when it searches one (ms) */
const openerReserveMs = (budgetSeconds: number) =>
  Math.max(3_000, Math.round(budgetSeconds * 1000 * 0.1))

/** How long a search may take (seconds) */
const BUDGETS = [30, 120, 300] as const
/** Rotations shown after a search */
const SHOWN = 25
/** The best rotations a search found that get builds of their own */
const CONFIRMED = 3
/** What the last search could change: the next one starts from it */
let lastKinds: RotationEditKinds = allRotationEdits
/** Quick: a time limit; Full: until nothing within reach is better (at most `FULL_MINUTES`) */
type SearchMode = 'quick' | 'full'
let lastMode: SearchMode = 'quick'
let lastBudget: (typeof BUDGETS)[number] = 120

/** A search, as its dialog shows it (kept in `useSearchMemory` when the dialog closes) */
interface RememberedSearch {
  run: SearchRun
  running: boolean
  progress: RotationSearchProgress
  /** A full search's: `from`, what the last pass's estimates are against */
  result: RotationSearchResult & { from?: RotationCandidate }
  error: string
  /** Its mode */
  searched: SearchMode
  /** The written rotation as the search played it */
  yours: RotationCandidate
  /** The best rotations' own builds: their DPS (null: none found), as they are run */
  confirmed: { total: number; dps: Record<string, number | null> }
  /** The opener found for the best rotation, when it beats the one written */
  opener: FoundOpener
  /** The opener searched for the best rotation when none beat the one written */
  openerKept: KeptOpener
  /** Its fight (`fightObjective`): set as it starts, for its rows' clear times */
  fightScore: FightScoreOf
}
const FULL_MINUTES = 20
const pause = yieldToPage

/** Step orders a Quick search plays first, at most (more: its diagnosis orders the steps) */
const QUICK_ORDERS = 24

/**
 * What a Quick search starts from besides the written rotation: the team's templates and, for a
 * rotation of few steps, its steps in every other order
 */
function quickStarts(seed: string, names: readonly RotationMember[]) {
  const steps = rotationWords(seed, names)
  const guard = rotationGuard(steps)
  const orders = stepOrders(steps).filter(guard)
  return [
    ...(orders.length <= QUICK_ORDERS ? orders.map(wordsRotationText) : []),
    ...templateSeeds(seed, names),
  ]
}

/** Portion of a Quick search budget reserved for confirming the best rotations' own builds (ms) */
export const confirmReserveMs = (budgetSeconds: number) =>
  Math.min(45_000, Math.max(10_000, Math.round(budgetSeconds * 1000 * 0.25)))

/**
 * A tab's rotation search, from the rotation in the writer: thousands of rotations a change or a
 * few away, played with the builds shown (`searchRotations`), the best offered to use
 */
export function RotationSearchButton({
  tab,
  teamId,
  text,
  names,
  base,
  teamOpt,
  onUse,
  onSetup,
  compact,
  disabled,
  attackStates,
  fight,
  savedOverride,
}: {
  /** The tab it is on: KQM theorycrafting's, or Team optimize's */
  tab: RotationSearchBase['tab']
  teamId: string
  text: string
  names: RotationMember[]
  /** The builds shown, as they played the rotation; absent: no current result */
  base: RotationSearchBase | undefined
  /** Current tab settings (for confirming builds with live ER/weapon/filter settings) */
  teamOpt?: TeamOpt
  onUse: (text: string, opener?: FoundOpener) => void
  onSetup?: () => void
  /** The states a run gives every attack now (Wolf's Gravestone's uptime) */
  attackStates?: RefObject<readonly RunAttackState[] | undefined>
  /** The fight against the tab's enemy shown: a search ranks rotations by their clear time */
  fight?: RefObject<SearchFight | undefined>
  /** Live modal rotation settings when launched from the Write rotation modal */
  savedOverride?: {
    opener: string
    timing: RotationTimingSettings
    frameData: FrameData
  }
  /** On the rotation's line: a pill like its other settings */
  compact?: boolean
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const [open, setOpen] = useState(false)
  const written = !!text.trim()
  const team = tab === 'team'
  const ready = base?.tab === tab && written && !disabled
  const tip = (
    <Box component="span" sx={{ display: 'grid', gap: 1 }}>
      <span>
        <Box component="strong" sx={{ display: 'block' }}>
          {t('teamOpt.search.title', 'Optimize rotation')}
        </Box>
        {team
          ? t(
              'teamOpt.search.teamTip',
              'Tries thousands of small changes to this rotation (step order, actions, Normal Attack lengths, kit options like Sandrone’s beams) and plays each with the builds of your last run. The best few then get builds from your own artifacts and weapons. Your main DPS keeps its Burst and field time.'
            )
          : t(
              'teamOpt.search.tip',
              'Tries thousands of small changes to this rotation (step order, actions, Normal Attack lengths, kit options like Sandrone’s beams) and plays each with the builds of the last KQM run. Your main DPS keeps its Burst and field time.'
            )}
      </span>
      {!ready && (
        <Box component="span" sx={{ color: 'warning.main' }}>
          {written
            ? team
              ? t(
                  'teamOpt.search.teamNeedsRun',
                  'Optimize the team first: the search starts from the builds it finds and uses them as its base.'
                )
              : t(
                  'teamOpt.search.needsRun',
                  'Generate builds first: the search starts from the rotation those builds were found for and uses them as its base.'
                )
            : t(
                'teamOpt.search.needsText',
                'Write a rotation first: the search starts from it.'
              )}
        </Box>
      )}
    </Box>
  )
  return (
    <>
      <Tooltip arrow title={tip} placement="top">
        <span>
          {compact ? (
            <ButtonBase
              disabled={disabled}
              onClick={() => setOpen(true)}
              sx={{
                ...quickSx,
                ...focusSx,
                height: 28,
                px: 0.875,
                gap: 0.5,
                borderRadius: 999,
                border: '1px solid transparent',
                fontSize: 13,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                color: 'text.primary',
                '&:hover': {
                  bgcolor: alpha(giTokens.parchment, 0.05),
                  borderColor: tokens.hairlineStrong,
                },
                '&.Mui-disabled': { opacity: 0.5 },
              }}
            >
              <AutoFixHighIcon sx={{ fontSize: 15, color: tokens.gold }} />
              {t('teamOpt.search.rotations', 'Search rotations')}
            </ButtonBase>
          ) : (
            <Button
              size="small"
              color="inherit"
              disabled={disabled}
              startIcon={
                <AutoFixHighIcon sx={{ fontSize: '15px !important' }} />
              }
              onClick={() => setOpen(true)}
              sx={{
                fontSize: 12.5,
                whiteSpace: 'nowrap',
                color: 'text.secondary',
              }}
            >
              {t('teamOpt.search.rotations', 'Search rotations')}
            </Button>
          )}
        </span>
      </Tooltip>
      {open && ready && base?.tab === tab && (
        <RotationSearchDialog
          teamId={teamId}
          seed={text}
          names={names}
          base={base}
          teamOpt={teamOpt}
          attackStates={attackStates}
          fight={fight}
          savedOverride={savedOverride}
          onClose={() => setOpen(false)}
          onUse={(chosen, opener) => {
            onUse(chosen, opener)
            setOpen(false)
          }}
        />
      )}
      {open && !ready && (
        <ModalWrapper
          open
          onClose={() => setOpen(false)}
          aria-label={t('teamOpt.search.rotations', 'Search rotations')}
          containerProps={{ maxWidth: 'xs' }}
        >
          <CardThemed>
            <DialogHead
              title={t('teamOpt.search.rotations', 'Search rotations')}
              onClose={() => setOpen(false)}
            />
            <Box sx={{ p: 2, display: 'grid', gap: 1.5 }}>
              <Typography>
                {!written
                  ? t(
                      'teamOpt.search.needsText',
                      'Write a rotation first: the search starts from it.'
                    )
                  : team
                    ? t(
                        'teamOpt.search.gearRequired',
                        'Run gear optimization first. Rotation search uses those builds as a baseline.'
                      )
                    : t(
                        'teamOpt.search.kqmRequired',
                        'Generate KQM builds first to give rotation search a baseline.'
                      )}
              </Typography>
              {written && !base && onSetup && (
                <Button
                  variant="contained"
                  onClick={() => {
                    setOpen(false)
                    onSetup()
                  }}
                >
                  {t('teamOpt.run.gear', 'Optimize gear')}
                </Button>
              )}
            </Box>
          </CardThemed>
        </ModalWrapper>
      )}
    </>
  )
}

/**
 * Filter and rank candidate rotations for display: confirmed winners first (by their real DPS with
 * their own builds), dropping any confirmed rotation that failed requirements (`null`) or did not
 * beat `runDps`, followed by unconfirmed candidates whose estimate beats the seed.
 */
export function betterRotationCandidates({
  top,
  rowSeed,
  confirmed,
  fullDone,
  ended,
  from,
  runDps,
  limit = SHOWN,
}: {
  top: readonly RotationCandidate[] | undefined
  rowSeed: RotationCandidate | undefined
  confirmed: Readonly<Record<string, number | null>> | undefined
  fullDone: boolean
  ended?: RotationSearchResult['ended']
  from?: RotationCandidate
  runDps: number
  limit?: number
}): RotationCandidate[] {
  if (!rowSeed || !top) return []
  const own = (c: RotationCandidate) =>
    confirmed && c.text in confirmed ? confirmed[c.text] : undefined
  const beatsUnconfirmed = (c: RotationCandidate, base: RotationCandidate) =>
    c.estimate > base.estimate * (1 + 1e-4) &&
    candidateRank(c) > candidateRank(base) * (1 + 1e-4)
  // (stopped or out of time: those found without builds of their own yet after them)
  if (fullDone) {
    const base = from ?? rowSeed
    return [
      ...top
        .filter((c) => {
          const dps = own(c)
          return typeof dps === 'number' && dps > runDps * (1 + 1e-4)
        })
        .sort((a, b) => (own(b) as number) - (own(a) as number)),
      ...(ended === 'converged'
        ? []
        : top.filter((c) => own(c) === undefined && beatsUnconfirmed(c, base))),
    ].slice(0, limit)
  }
  const found = top
    .filter((c) => {
      const dps = own(c)
      return dps !== undefined
        ? dps !== null && dps > runDps * (1 + 1e-4)
        : beatsUnconfirmed(c, rowSeed)
    })
    .slice(0, limit)
  return [
    ...found
      .filter((c) => typeof own(c) === 'number')
      .sort((a, b) => (own(b) as number) - (own(a) as number)),
    ...found.filter((c) => own(c) === undefined),
  ]
}

function RotationSearchDialog({
  teamId,
  seed,
  names,
  base,
  teamOpt,
  attackStates,
  fight,
  savedOverride,
  onClose,
  onUse,
}: {
  teamId: string
  seed: string
  names: RotationMember[]
  base: RotationSearchBase
  teamOpt?: TeamOpt
  attackStates?: RefObject<readonly RunAttackState[] | undefined>
  fight?: RefObject<SearchFight | undefined>
  savedOverride?: {
    opener: string
    timing: RotationTimingSettings
    frameData: FrameData
  }
  onClose: () => void
  onUse: (text: string, opener?: FoundOpener) => void
}) {
  const { t, i18n } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [maxWorkers] = useNumWorkers()
  const team = base.tab === 'team'
  const stored = useRotationSettings(team ? teamId : kqmRotationId(teamId))
  const saved = savedOverride ?? stored
  // (what the search plays with, and how the tab finds builds of its own for a rotation)
  const source = useMemo<RotationSearchSource>(() => {
    const settings = {
      opener: saved.opener,
      timing: saved.timing,
      frameData: saved.frameData,
    }
    const states = () => attackStates?.current ?? undefined
    return base.tab === 'team'
      ? teamSearchSource({
          database,
          gender,
          teamId,
          names,
          teamOpt: base.teamOpt,
          liveTeamOpt: teamOpt,
          result: base.result,
          saved: settings,
          attackStates: states,
          rankingBonusStats: () => base.rankingBonusStats?.current ?? undefined,
          maxWorkers,
        })
      : kqmSearchSource({
          database,
          gender,
          i18n,
          teamId,
          names,
          teamOpt: base.teamOpt,
          result: base.result,
          saved: settings,
          attackStates: states,
          gains: kqmRollGains(base.result),
        })
  }, [
    base,
    teamOpt,
    database,
    gender,
    i18n,
    teamId,
    names,
    saved.opener,
    saved.timing,
    saved.frameData,
    attackStates,
    maxWorkers,
  ])
  const [budget, setBudget] = useState(lastBudget)
  // (the last search, kept when the dialog closes: shown again when it opens)
  const memory = useSearchMemory<RememberedSearch>(`${base.tab}:${teamId}`)
  const [run, setRun] = useRemembered(memory, 'run')
  const [runningNow, setRunning] = useRemembered(memory, 'running')
  const running = !!runningNow
  const [progress, setProgress] = useRemembered(memory, 'progress')
  const [result, setResult] = useRemembered(memory, 'result')
  const [error, setError] = useRemembered(memory, 'error')
  const [threads, setThreads] = useState(0)
  const [kinds, setKinds] = useState(lastKinds)
  const [mode, setMode] = useState(lastMode)
  const [searched, setSearched] = useRemembered(memory, 'searched')
  /** A full search's stage, while it runs */
  const [stage, setStage] = useState<FullSearchStage>()
  const [yours, setYours] = useRemembered(memory, 'yours')
  const [confirmed, setConfirmed] = useRemembered(memory, 'confirmed')
  // (what Energy Recharge costs the builds takes a long step: worked out while the dialog waits,
  // not after Search; kept with the result)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const id = window.requestIdleCallback
      ? window.requestIdleCallback(
          () => void source.prices(pause).catch(() => undefined),
          { timeout: 2000 }
        )
      : window.setTimeout(
          () => void source.prices(pause).catch(() => undefined),
          500
        )
    return () =>
      window.cancelIdleCallback
        ? window.cancelIdleCallback(id)
        : clearTimeout(id)
  }, [source])
  const cancelled = useRef(false)
  const release = useRef<() => void>()
  const abortConfirm = useRef<() => void>()
  const stopAll = useCallback(() => {
    cancelled.current = true
    release.current?.()
    abortConfirm.current?.()
  }, [])
  useEffect(() => () => stopAll(), [stopAll])

  const [opener, setOpener] = useRemembered(memory, 'opener')
  const [openerKept, setOpenerKept] = useRemembered(memory, 'openerKept')
  /** The unchecked rotations after the checked ones, unfolded */
  const [showMore, setShowMore] = useState(false)
  /** A Quick search's opener search is running */
  const [openerRunning, setOpenerRunning] = useState(false)
  /** The rotations (or first rotations) just played, newest first, shown while it searches */
  const [recent, setRecent] = useState<RecentTry[]>([])
  /** Your rotation's DPS, what a first rotation tried is compared with */
  const yoursDps = useRef(0)
  const openerTries = useRef<RecentTry[]>([])
  const triedAt = useRef(0)
  const showOpenerTried = useCallback((text: string, score?: RotationScore) => {
    const played = !!score && score.dps > 0 && yoursDps.current > 0
    openerTries.current = [
      {
        text,
        gain: played ? score.dps / yoursDps.current - 1 : undefined,
        kept: played,
        first: true,
      },
      ...openerTries.current,
    ].slice(0, RECENT_SHOWN)
    const now = Date.now()
    if (now - triedAt.current < RECENT_MS) return
    triedAt.current = now
    setRecent(openerTries.current)
  }, [])
  const showProgress = useCallback(
    (p: RotationSearchProgress) => {
      yoursDps.current = p.seed.dps
      setProgress(p)
      if (p.recent) setRecent(p.recent.map((r) => ({ ...r, first: false })))
    },
    [setProgress]
  )
  /**
   * Openers are searched for too, and how they play (`openerPlan`): one is written, the fight
   * starts with no energy, or the rotations are counted from the start
   */
  const openers = openerPlan(
    saved.timing,
    saved.opener,
    tabStartsWithoutEnergy(database, teamId, !team, base.teamOpt)
  )
  const [fightScore, setFightScore] = useRemembered(memory, 'fightScore')
  /** The fight against the tab's enemy now, for a search starting: none without its HP */
  const startFight = () => {
    const shown = fight?.current
    const scoreFight = shown
      ? fightObjective(shown.enemy, shown.team)
      : undefined
    setFightScore(() => scoreFight)
    return scoreFight
  }

  const startFull = () => {
    memory.from = fromNow
    cancelled.current = false
    setOpener(undefined)
    setOpenerKept(undefined)
    setRecent([])
    openerTries.current = []
    const scoreFight = startFight()
    setResult(undefined)
    setError(undefined)
    setProgress(undefined)
    setConfirmed(undefined)
    setStage(undefined)
    setYours(undefined)
    setThreads(0)
    setSearched('full')
    setRun({ start: Date.now(), budget: FULL_MINUTES * 60 })
    setRunning(true)
    let shown = 0
    fullRotationSearch({
      database,
      names,
      source,
      seed,
      kinds,
      fight: scoreFight,
      openers,
      deadline: Date.now() + FULL_MINUTES * 60_000,
      pause,
      isCancelled: () => cancelled.current,
      onStage: setStage,
      onThreads: setThreads,
      onAbort: (abort) => {
        abortConfirm.current = abort
      },
      onConfirmed: (dps) =>
        setConfirmed({ total: Object.keys(dps).length, dps }),
      onProgress: (p) => {
        if (p.round === 0) setYours((y) => y ?? p.seed)
        const now = Date.now()
        if (
          now - shown < RECENT_MS &&
          p.roundPlayed > 0 &&
          p.roundPlayed < p.roundSize
        )
          return
        shown = now
        showProgress(p)
      },
      onOpenerTrying: showOpenerTried,
    })
      .then((found) => {
        setOpener(found.opener)
        setOpenerKept(found.openerKept)
        setYours(found.seed)
        setConfirmed({
          total: Object.keys(found.confirmed).length,
          dps: found.confirmed,
        })
        setResult(found)
      })
      .catch((e) => {
        if (!cancelled.current) setError(String((e as Error)?.message ?? e))
      })
      .finally(() => {
        abortConfirm.current = undefined
        setThreads(0)
        setRun((r) => r && { ...r, end: Date.now() })
        setRunning(false)
        setStage(undefined)
        setRecent([])
      })
  }

  const start = () => {
    if (mode === 'full') return startFull()
    memory.from = fromNow
    cancelled.current = false
    setResult(undefined)
    setError(undefined)
    setProgress(undefined)
    setConfirmed(undefined)
    setStage(undefined)
    setYours(undefined)
    setThreads(0)
    setSearched('quick')
    setRun({ start: Date.now(), budget })
    setRunning(true)
    setOpener(undefined)
    setOpenerKept(undefined)
    setOpenerRunning(false)
    setRecent([])
    openerTries.current = []
    const scoreFight = startFight()
    let player: ReturnType<typeof rotationSearchPlayer>
    try {
      player = rotationSearchPlayer(
        database,
        scoreFight ? { ...source.setup, fight: true } : source.setup
      )
    } catch (e) {
      setError(String((e as Error)?.message ?? e))
      setRunning(false)
      return
    }
    release.current = player.release
    setThreads(player.threads())
    let shown = 0
    let released = false
    const done = () => {
      if (released) return
      released = true
      player.release()
      release.current = undefined
      setThreads(0)
    }
    let confirmTimer: ReturnType<typeof setTimeout> | undefined
    ;(async () => {
      // (the click shows the search running before its first work)
      await pause()
      if (cancelled.current) return
      // (what Energy Recharge costs the builds: a rotation that needs less gains what it frees)
      const prices = await source.prices(pause).catch(() => ({}))
      const erCost = erCostOf(prices)
      if (cancelled.current) return
      const startMs = Date.now()
      const totalDeadline = startMs + budget * 1000
      const openerDeadline = totalDeadline - confirmReserveMs(budget)
      const searchDeadline = openers
        ? openerDeadline - openerReserveMs(budget)
        : openerDeadline
      setRun((r) => r && { ...r, start: startMs })
      const found = await searchRotations({
        seed,
        starts: quickStarts(seed, names),
        members: names,
        score: player.score,
        verify: player.verify,
        deadline: searchDeadline,
        funded: source.funded,
        caps: erCaps(prices),
        erCost,
        objective: scoreFight && ((s) => scoreFight(s)?.dps),
        prices,
        kinds,
        fixedCadence: handSetCadence(source.setup),
        weapons: heldWeapons(source.setup),
        constellations: source.setup.constellations,
        isCancelled: () => cancelled.current,
        onProgress: (p) => {
          const now = Date.now()
          if (
            now - shown < RECENT_MS &&
            p.roundPlayed > 0 &&
            p.roundPlayed < p.roundSize
          )
            return
          shown = now
          showProgress(p)
          setThreads(player.threads())
        },
      })
      setResult(found)
      if (openers && !cancelled.current) {
        const [best] = found.best
        const worth = (s: RotationScore) =>
          (scoreFight?.(s)?.dps ?? s.dps) - erCost(s, found.seed)
        setOpenerRunning(true)
        const opened = await searchOpeners({
          text: best.text,
          opener: saved.opener,
          ...openers,
          members: names,
          score: player.score,
          estimate: worth,
          fits: energyFits(found.seed, 20, source.funded, erCaps(prices)),
          kinds,
          constellations: source.setup.constellations,
          deadline: openerDeadline,
          isCancelled: () => cancelled.current,
          onTrying: showOpenerTried,
        }).catch(() => undefined)
        setOpenerRunning(false)
        setRecent([])
        if (opened && opened.gain > 1e-4)
          setOpener({
            text: best.text,
            opener: opened.best,
            gain: opened.gain,
            counted: opened.bestCounted,
            turnsCounted: opened.bestCounted && !openers.counted,
          })
        else if (opened)
          setOpenerKept({ counted: openers.counted, played: opened.played })
      }
      done()
      // (the best get builds of their own, as the tab's run of the rotation would find them)
      const best = plansFirst(
        found.best.filter(
          (c) =>
            c.estimate > found.seed.estimate * (1 + 1e-4) &&
            candidateRank(c) > candidateRank(found.seed) * (1 + 1e-4)
        ),
        CONFIRMED,
        names
      )
      const dps: Record<string, number | null> = {}
      let timedOutConfirm = false
      if (best.length && !cancelled.current) {
        const remaining = totalDeadline - Date.now()
        if (remaining <= 0) {
          timedOutConfirm = true
        } else {
          confirmTimer = setTimeout(() => {
            timedOutConfirm = true
            abortConfirm.current?.()
          }, remaining)
          const confirmStop = () =>
            cancelled.current || timedOutConfirm || Date.now() >= totalDeadline
          for (const c of best) {
            if (confirmStop()) {
              if (!cancelled.current) timedOutConfirm = true
              break
            }
            setConfirmed({ total: best.length, dps: { ...dps } })
            const run = await source
              .confirm(c.text, confirmStop, (abort) => {
                abortConfirm.current = abort
              })
              .catch(() => undefined)
            abortConfirm.current = undefined
            if (confirmStop()) {
              if (!cancelled.current) timedOutConfirm = true
              break
            }
            dps[c.text] = run ? run.dps : null
          }
          if (Object.keys(dps).length)
            setConfirmed({ total: Object.keys(dps).length, dps: { ...dps } })
          else setConfirmed(undefined)
        }
      }
      if (cancelled.current) setResult({ ...found, ended: 'cancelled' })
      else if (timedOutConfirm) setResult({ ...found, ended: 'time' })
    })()
      .catch((e) => setError(String((e as Error)?.message ?? e)))
      .finally(() => {
        if (confirmTimer !== undefined) clearTimeout(confirmTimer)
        abortConfirm.current = undefined
        done()
        setRun((r) => r && { ...r, end: Date.now() })
        setRunning(false)
      })
  }

  const funded = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(source.funded).map(([k, er]) => [k, Math.round(er ?? 0)])
      ) as Partial<Record<CharacterKey, number>>,
    [source]
  )
  const seedWords = useMemo(() => rotationWords(seed, names), [seed, names])
  const openerWords = useMemo(
    () =>
      saved.opener.trim() ? rotationWords(saved.opener, names) : undefined,
    [saved.opener, names]
  )
  const seedScore = yours ?? result?.seed ?? progress?.seed
  /** What the rows' estimates are against: the search's own start (a full search's pass's) */
  const rowSeed = (running ? progress?.seed : undefined) ?? seedScore
  const top = result?.best ?? progress?.top
  /** What a search would start from now */
  const fromNow = useMemo<SearchFrom>(
    () => ({
      seed,
      opener: saved.opener,
      settings: JSON.stringify([saved.timing, saved.frameData]),
      builds: searchBuildsKey(base),
    }),
    [seed, saved.opener, saved.timing, saved.frameData, base]
  )
  // (a search kept from before the tab changed: shown, and said to be from before)
  const from = memory.from
  const stale: StaleReason | undefined =
    !run || running || !from
      ? undefined
      : from.seed !== fromNow.seed || from.opener !== fromNow.opener
        ? top?.some((c) => c.text === seed && c.text !== from.seed)
          ? 'used'
          : 'rotation'
        : from.builds !== fromNow.builds
          ? 'builds'
          : from.settings !== fromNow.settings
            ? 'settings'
            : undefined
  const staleSeed = useMemo(
    () =>
      stale === 'rotation' && from
        ? rotationWords(from.seed, names)
        : undefined,
    [stale, from, names]
  )
  const runDps = source.dps
  const fullDone = searched === 'full' && !!result && !running
  const better = useMemo(
    () =>
      betterRotationCandidates({
        top,
        rowSeed,
        confirmed: confirmed?.dps,
        fullDone,
        ended: result?.ended,
        from: result?.from,
        runDps,
      }),
    [top, rowSeed, confirmed, fullDone, runDps, result]
  )
  const checking =
    searched === 'quick' &&
    running &&
    !!confirmed &&
    Object.keys(confirmed.dps).length < confirmed.total
  // (the settings column stays put while a search reports progress)
  const startNow = useRef(start)
  startNow.current = start
  const onStart = useCallback(() => startNow.current(), [])
  const latestUse = useRef(onUse)
  latestUse.current = onUse
  const onUseRow = useCallback(
    (text: string, found?: FoundOpener) => latestUse.current(text, found),
    []
  )
  const onMode = useCallback((m: SearchMode) => {
    lastMode = m
    setMode(m)
  }, [])
  const onBudget = useCallback((b: number) => {
    lastBudget = b as (typeof BUDGETS)[number]
    setBudget(lastBudget)
  }, [])
  const onKinds = useCallback((k: RotationEditKinds) => {
    lastKinds = k
    setKinds(k)
  }, [])
  const kindList = useMemo(() => editKinds(t), [t])
  const isChecked = (c: RotationCandidate) =>
    typeof confirmed?.dps[c.text] === 'number'
  const checkedRows = better.filter(isChecked)
  const replayRows = better.filter((c) => !isChecked(c))
  const folded = !running && !!checkedRows.length && !!replayRows.length
  const checkedList = useRef<HTMLDivElement>(null)
  useListMotion(checkedList, checkedRows.map((c) => c.text).join('\n'))
  const replayList = useRef<HTMLDivElement>(null)
  useListMotion(
    replayList,
    folded && !showMore ? '' : replayRows.map((c) => c.text).join('\n')
  )
  const ended = result?.ended
  const firstSearch = !!(openers?.counted || openers?.fromLoop)
  const statusText =
    searched === 'full' && running && stage
      ? fullStageText(t, stage, progress, team, firstSearch)
      : checking && confirmed
        ? t(team ? 'teamOpt.search.teamChecking' : 'teamOpt.search.checking', {
            defaultValue: team
              ? 'Finding builds from your inventory for the best {{total}} · {{done}} of {{total}}'
              : 'Finding KQM builds for the best {{total}} · {{done}} of {{total}}',
            total: confirmed.total,
            done: Object.keys(confirmed.dps).length + 1,
          })
        : running && openerRunning
          ? openerSearchText(t, firstSearch)
          : progress && (!running || progress.round > 0)
            ? running
              ? t('teamOpt.search.progress', {
                  defaultValue_one:
                    'Round {{round}} · {{stage}} · {{played}} rotation played',
                  defaultValue_other:
                    'Round {{round}} · {{stage}} · {{played}} rotations played',
                  count: progress.played,
                  round: progress.round,
                  stage: searchStageText(t, progress.stage),
                  played: progress.played.toLocaleString(),
                })
              : `${t('teamOpt.search.played', {
                  defaultValue_one: '{{played}} rotation played',
                  defaultValue_other: '{{played}} rotations played',
                  count: result?.played ?? progress.played,
                  played: (result?.played ?? progress.played).toLocaleString(),
                })}${
                  ended
                    ? ` · ${
                        searched === 'full' && ended === 'converged'
                          ? t(
                              'teamOpt.search.fullConverged',
                              'the best within reach'
                            )
                          : endedText(t, ended)
                      }`
                    : ''
                }`
            : t('teamOpt.search.starting', 'Starting…')
  const row = (c: RotationCandidate, first: boolean) => (
    <CandidateRow
      key={c.text}
      candidate={c}
      seed={(fullDone ? result?.from : undefined) ?? rowSeed!}
      names={names}
      funded={funded}
      own={confirmed?.dps[c.text]}
      runDps={runDps}
      team={team}
      fightScore={fightScore}
      opener={opener?.text === c.text ? opener : undefined}
      defaultOpen={first && !running}
      running={running}
      inUse={stale === 'used' && c.text === seed}
      onUse={onUseRow}
    />
  )
  const stopped =
    ended === 'cancelled' || (searched === 'full' && ended !== 'converged')
  return (
    <ModalWrapper
      open
      // (a click beside it doesn't close it: Escape and its close button do)
      onClose={(_, reason) => reason !== 'backdropClick' && onClose()}
      containerProps={{ maxWidth: 'md' }}
      aria-label={t('teamOpt.search.rotations', 'Search rotations')}
    >
      <CardThemed>
        <DialogHead
          title={t('teamOpt.search.rotations', 'Search rotations')}
          info={
            team
              ? t(
                  'teamOpt.search.teamHow',
                  'First plays other plans for your rotation: the team’s templates, your steps in other orders, Burst cadences, particles funneled to the member whose Energy Recharge costs the most, and buffs ordered to last onto your main DPS. Then plays thousands of rotations one change away from the best of each plan (what you let it change: the order, members coming back on the field, attack strings, skills and kit options, Burst cadence), with the builds of your last run. Your main DPS keeps its Burst and field time, and a rotation must not need more Energy Recharge than your artifacts can give. The best few of different plans then get builds from your own artifacts and weapons (a run of Team optimize with the rotation, your settings and requirements as they are), and are ranked by their DPS with them. Quick stops at its time limit. Full goes on until no change to the best rotations is better and a wider round finds nothing either, and searches again with the best one’s own builds until it stays the best: the best rotation within reach of your plan (not every rotation there could be).'
                )
              : t(
                  'teamOpt.search.how',
                  'First plays other plans for your rotation: the team’s templates, your steps in other orders, Burst cadences, particles funneled to the member whose Energy Recharge costs the most, and buffs ordered to last onto your main DPS. Then plays thousands of rotations one change away from the best of each plan (what you let it change: the order, members coming back on the field, attack strings, skills and kit options, Burst cadence), with the KQM builds shown. A rotation that needs less Energy Recharge gains the damage stats that frees (an ER Sands swapped for another, past what substats can hold), one that needs more pays for it. Your main DPS keeps its Burst and field time, and a rotation must not need more Energy Recharge than a KQM build can reach. The best few of different plans then get their own KQM builds, and are ranked by their DPS with them. Quick stops at its time limit. Full goes on until no change to the best rotations is better and a wider round finds nothing either, and searches again with the best one’s own builds until it stays the best: the best rotation within reach of your plan (not every rotation there could be).'
                )
          }
          onClose={onClose}
        />
        <Box
          sx={{
            px: { xs: 1.5, sm: 2.5 },
            py: 1.5,
            borderBottom: hairline,
            display: 'grid',
            gap: 0.75,
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'baseline',
              flexWrap: 'wrap',
              columnGap: 1,
            }}
          >
            <Typography sx={{ ...type.label, flexGrow: 1 }}>
              {t('teamOpt.search.yourRotation', 'Your rotation')}
            </Typography>
            {seedScore && !stale && (
              <Typography sx={{ ...type.label, ...numSx }}>
                {seedScore.time.toFixed(1)} s ·{' '}
                <Box
                  component="span"
                  sx={{ color: 'text.primary', fontWeight: 700 }}
                >
                  {formatDamage(seedScore.dps, true)} DPS
                </Box>{' '}
                {t('teamOpt.search.replayShort', 'replay')}
              </Typography>
            )}
          </Box>
          <RotationView steps={seedWords} />
          {openerWords && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                columnGap: 1,
                rowGap: 0.5,
              }}
            >
              <Typography sx={type.label}>
                {openers?.counted
                  ? t(
                      'teamOpt.search.yourFirstShort',
                      'First rotation, counted'
                    )
                  : t('teamOpt.search.yourSetupShort', 'Opener')}
              </Typography>
              <RotationView steps={openerWords} compact />
            </Box>
          )}
        </Box>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '236px minmax(0, 1fr)' },
            gridTemplateRows: { md: 'minmax(0, 1fr)' },
            height: { md: 'min(560px, 62vh)' },
            maxHeight: { xs: 'calc(100dvh - 230px)', md: 'none' },
            overflowY: { xs: 'auto', md: 'hidden' },
          }}
        >
          <SearchSettingsPane
            mode={mode}
            onMode={onMode}
            budget={budget}
            budgets={BUDGETS}
            onBudget={onBudget}
            kinds={kinds}
            kindList={kindList}
            onKinds={onKinds}
            running={running}
            searched={!!result}
            onStart={onStart}
            onStop={stopAll}
          />
          <Box
            sx={{
              px: { xs: 1.5, sm: 2.5 },
              py: 2,
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
              overflowY: { md: 'auto' },
              minWidth: 0,
              '& > *': { flexShrink: 0 },
            }}
          >
            {source.manualEr && (
              <Alert severity="info" variant="outlined" sx={{ py: 0 }}>
                {t(
                  'teamOpt.search.manualEr',
                  'Your Energy Recharge requirements are typed in, so a rotation that needs less ER gains nothing here. With the ER calculator (Automatic), the search counts what funneling particles and Burst cadences free.'
                )}
              </Alert>
            )}
            {!run && !result ? (
              <SearchSetup
                names={names}
                funded={funded}
                opener={openerWords}
                openerCounted={!!openers?.counted}
                team={team}
                runDps={runDps}
                confirmed={CONFIRMED}
              />
            ) : (
              <>
                {stale && <StaleNote reason={stale} searchedFrom={staleSeed} />}
                {run && (
                  <Box sx={{ display: 'grid', gap: 0.75 }}>
                    <Box
                      sx={{
                        ...numSx,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        minHeight: 22,
                      }}
                    >
                      {running ? (
                        <Box
                          component="span"
                          sx={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            flexShrink: 0,
                            bgcolor: 'success.main',
                            animation: 'searchPulse 1.4s ease-in-out infinite',
                            '@keyframes searchPulse': {
                              '0%, 100%': { opacity: 1 },
                              '50%': { opacity: 0.35 },
                            },
                            '@media (prefers-reduced-motion: reduce)': {
                              animation: 'none',
                            },
                          }}
                        />
                      ) : (
                        ended &&
                        (ended === 'cancelled' ? (
                          <StopCircleOutlinedIcon
                            sx={{ fontSize: 16, color: 'text.secondary' }}
                          />
                        ) : (
                          <CheckCircleRoundedIcon
                            sx={{ fontSize: 16, color: 'success.main' }}
                          />
                        ))
                      )}
                      <Box
                        component="span"
                        sx={{
                          flexGrow: 1,
                          minWidth: 0,
                          fontSize: 13.5,
                          fontWeight: 600,
                        }}
                      >
                        {statusText}
                      </Box>
                      <Box
                        component="span"
                        sx={{
                          ...type.label,
                          display: 'flex',
                          gap: 1,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {running &&
                          threads > 0 &&
                          !checking &&
                          stage?.phase !== 'builds' && (
                            <Box
                              component="span"
                              sx={{ display: { xs: 'none', sm: 'inline' } }}
                            >
                              {threads === 1
                                ? t('teamOpt.search.oneThread', '1 thread')
                                : t('teamOpt.search.threads', {
                                    defaultValue: '{{threads}} threads',
                                    threads,
                                  })}
                            </Box>
                          )}
                        <Clock run={run} running={running} />
                      </Box>
                    </Box>
                    <TimeBar
                      run={run}
                      running={running}
                      stopped={ended === 'cancelled'}
                    />
                  </Box>
                )}
                {running &&
                  !!recent.length &&
                  !checking &&
                  stage?.phase !== 'builds' && (
                    <RecentTried
                      recent={recent}
                      names={names}
                      yours={seedWords}
                    />
                  )}
                {error && <Alert severity="error">{error}</Alert>}
                {!!better.length && seedScore && (
                  <Box sx={{ display: 'grid' }}>
                    {!!checkedRows.length && (
                      <>
                        <GroupHead
                          checked
                          title={t(
                            'teamOpt.search.checkedBuilds',
                            'Checked builds'
                          )}
                          note={t('teamOpt.search.vsLastRun', {
                            defaultValue: 'vs {{dps}} DPS · last run',
                            dps: formatDamage(runDps, true),
                          })}
                        />
                        <Box ref={checkedList} sx={candidateListSx}>
                          {checkedRows.map((c, i) => row(c, i === 0))}
                        </Box>
                      </>
                    )}
                    {folded && (
                      <ButtonBase
                        onClick={() => setShowMore((v) => !v)}
                        aria-expanded={showMore}
                        sx={{
                          ...focusSx,
                          justifyContent: 'flex-start',
                          gap: 0.75,
                          minHeight: 44,
                          px: 0.5,
                          mt: 0.5,
                          borderTop: hairline,
                          fontSize: 12.5,
                          color: showMore ? 'text.primary' : 'text.secondary',
                          '&:hover': { color: 'text.primary' },
                        }}
                      >
                        <ExpandMoreRoundedIcon
                          sx={{
                            fontSize: 18,
                            transition: `transform 180ms ${tokens.ease}`,
                            transform: showMore ? 'none' : 'rotate(-90deg)',
                          }}
                        />
                        {t('teamOpt.search.moreReplays', {
                          defaultValue: '{{count}} more replays',
                          count: replayRows.length,
                        })}
                        <Box
                          component="span"
                          sx={{ ml: 'auto', fontSize: 12, fontWeight: 400 }}
                        >
                          {t(
                            'teamOpt.search.sameBuildsUnverified',
                            'Same builds · unverified'
                          )}
                        </Box>
                      </ButtonBase>
                    )}
                    {!!replayRows.length && (!folded || showMore) && (
                      <>
                        <GroupHead
                          title={
                            running
                              ? t('teamOpt.search.bestSoFar', 'Best so far')
                              : t(
                                  'teamOpt.search.unverified',
                                  'Unverified replays'
                                )
                          }
                          note={t('teamOpt.search.vsReplayShort', {
                            defaultValue: 'vs {{dps}} DPS · replay',
                            dps: formatDamage(
                              (fullDone ? result?.from : undefined)?.estimate ??
                                rowSeed!.estimate,
                              true
                            ),
                          })}
                          divided={folded}
                        />
                        <Box ref={replayList} sx={candidateListSx}>
                          {replayRows.map((c, i) =>
                            row(c, !checkedRows.length && i === 0)
                          )}
                        </Box>
                      </>
                    )}
                  </Box>
                )}
                {!better.length && running && !error && (
                  <Box
                    sx={{
                      flexGrow: 1,
                      minHeight: 120,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 0.5,
                      color: 'text.secondary',
                      textAlign: 'center',
                    }}
                  >
                    <HourglassEmptyRoundedIcon
                      sx={{ fontSize: 20, opacity: 0.7 }}
                    />
                    <Typography sx={{ fontSize: 13 }}>
                      {t(
                        'teamOpt.search.appearHere',
                        'Better rotations appear here as they’re found.'
                      )}
                    </Typography>
                  </Box>
                )}
                {!better.length && !running && result && (
                  <Box
                    sx={{
                      ...insetSx,
                      p: 1.5,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      color: 'text.secondary',
                    }}
                  >
                    {stopped ? (
                      <HourglassEmptyRoundedIcon sx={{ fontSize: 18 }} />
                    ) : (
                      <CheckCircleRoundedIcon
                        sx={{ fontSize: 18, color: 'success.main' }}
                      />
                    )}
                    <Typography sx={{ fontSize: 13.5 }}>
                      {stopped
                        ? t(
                            'teamOpt.search.noneStopped',
                            'Stopped before it found a better rotation. Yours is unchanged.'
                          )
                        : searched === 'full'
                          ? team
                            ? t(
                                'teamOpt.search.teamNoneFull',
                                'No better rotation within reach: yours is the best with builds from your inventory.'
                              )
                            : t(
                                'teamOpt.search.noneFull',
                                'No better rotation within reach: yours is the best with its own KQM builds.'
                              )
                          : t(
                              'teamOpt.search.none',
                              'No better rotation one change away: yours is the best of its neighbours.'
                            )}
                    </Typography>
                  </Box>
                )}
                {!running &&
                  opener &&
                  !better.some((c) => c.text === opener.text) && (
                    <YourOpenerFound
                      opener={opener}
                      names={names}
                      onUse={onUse}
                    />
                  )}
                {!running && openerKept && (
                  <Typography sx={{ ...type.label, ...numSx }}>
                    {openerKept.counted
                      ? t('teamOpt.search.firstKept', {
                          defaultValue:
                            'First rotation: none of the {{played}} first rotations tried beats yours.',
                          played: openerKept.played.toLocaleString(),
                        })
                      : t('teamOpt.search.openerKept', {
                          defaultValue:
                            'Opener: none of the {{played}} openers tried beats yours.',
                          played: openerKept.played.toLocaleString(),
                        })}
                  </Typography>
                )}
              </>
            )}
          </Box>
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

/** A search: when it started, its time limit (s) and when it ended */
interface SearchRun {
  start: number
  budget: number
  end?: number
}

/** Where a full search is, as its status line says it */
const fullStageText = (
  t: TFunction,
  stage: FullSearchStage,
  progress: RotationSearchProgress | undefined,
  team: boolean,
  counted: boolean
) =>
  stage.phase === 'builds'
    ? t(team ? 'teamOpt.search.teamFullBuilds' : 'teamOpt.search.fullBuilds', {
        defaultValue: team
          ? 'Pass {{pass}} · builds from your inventory for the best {{total}} · {{done}} of {{total}}'
          : 'Pass {{pass}} · KQM builds for the best {{total}} · {{done}} of {{total}}',
        pass: stage.pass,
        total: stage.total,
        done: (stage.done ?? 0) + 1,
      })
    : stage.phase === 'search'
      ? t('teamOpt.search.fullRound', {
          defaultValue_one:
            'Pass {{pass}} · {{stage}} · round {{round}} · {{played}} rotation played',
          defaultValue_other:
            'Pass {{pass}} · {{stage}} · round {{round}} · {{played}} rotations played',
          count: progress?.played ?? 0,
          pass: stage.pass,
          stage: searchStageText(t, progress?.stage ?? 'macro'),
          round: progress?.round ?? 0,
          played: (progress?.played ?? 0).toLocaleString(),
        })
      : stage.phase === 'opener'
        ? `${t('teamOpt.search.fullPass', {
            defaultValue: 'Pass {{pass}}',
            pass: stage.pass,
          })} · ${openerSearchText(t, counted)}`
        : stage.phase === 'starts'
          ? t('teamOpt.search.fullStarts', {
              defaultValue:
                'Pass {{pass}} · playing the rotation it starts from',
              pass: stage.pass,
            })
          : t('teamOpt.search.fullStarting', {
              defaultValue: 'Pass {{pass}} · starting…',
              pass: stage.pass,
            })

/** A search looking for a better first rotation (counted) or opener for its best rotation */
const openerSearchText = (t: TFunction, counted: boolean) =>
  counted
    ? t('teamOpt.search.firstSearching', 'Trying other first rotations…')
    : t('teamOpt.search.openerSearching', 'Trying other openers…')

/** What a search is doing in a round, as a player reads it */
const searchStageText = (t: TFunction, stage: RotationSearchStage) =>
  stage === 'macro'
    ? t('teamOpt.search.stagePlans', 'other plans')
    : stage === 'widen'
      ? t('teamOpt.search.stageWiden', 'a wider round')
      : t('teamOpt.search.stageClimb', 'climbing')

const endedText = (t: TFunction, ended: RotationSearchResult['ended']) =>
  ended === 'converged'
    ? t('teamOpt.search.noFurtherGains', 'no further gains in the last pass')
    : ended === 'time'
      ? t('teamOpt.search.timeUp', 'time up')
      : ended === 'cancelled'
        ? t('teamOpt.search.stopped', 'stopped')
        : t('teamOpt.search.rounds', 'all rounds played')

/** What a search may change, as the dialog offers it */
const editKinds = (
  t: TFunction
): { key: keyof RotationEditKinds; label: string; tip: string }[] => [
  {
    key: 'order',
    label: t('teamOpt.search.kindOrder', 'Order'),
    tip: t(
      'teamOpt.search.kindOrderTip',
      'Members played in another order: two swapped, or one moved anywhere (a support right before the member who catches its particles)'
    ),
  },
  {
    key: 'visits',
    label: t('teamOpt.search.kindVisits', 'Coming back'),
    tip: t(
      'teamOpt.search.kindVisitsTip',
      'A member coming back on the field for a Skill or Burst (to refresh a buff), or a member’s extra visit left out'
    ),
  },
  {
    key: 'attacks',
    label: t('teamOpt.search.kindAttacks', 'Attack strings'),
    tip: t(
      'teamOpt.search.kindAttacksTip',
      'Normal Attack lengths, Charged Attacks and their kit options (Sandrone’s beams), plunges, and how often a group repeats'
    ),
  },
  {
    key: 'actions',
    label: t('teamOpt.search.kindActions', 'Skills & kit options'),
    tip: t(
      'teamOpt.search.kindActionsTip',
      'Skills, Bursts, dashes and jumps added, left out or moved in a member’s turn, and kit options (a held Skill)'
    ),
  },
  {
    key: 'cadence',
    label: t('teamOpt.search.kindCadence', 'Burst cadence'),
    tip: t(
      'teamOpt.search.kindCadenceTip',
      'A Burst used only when ready (“Q?”: every 2nd rotation, as the ER calculator counts it) or left out, and one used when ready made every rotation again. A cadence you set by hand in the ER calculator stays.'
    ),
  },
]

/** The builds a search plays with, as a key: another run, or other builds picked, changes it */
const searchBuildsKey = (base: RotationSearchBase) =>
  JSON.stringify([
    base.rotationKey,
    base.result.after.total,
    base.result.builds,
    'weapons' in base.result ? base.result.weapons : undefined,
  ])

/** Why the search shown is from before: what changed in the tab since */
type StaleReason = 'used' | 'rotation' | 'builds' | 'settings'

/** A search kept from before the tab changed: what changed, and that searching again refreshes it */
function StaleNote({
  reason,
  searchedFrom,
}: {
  reason: StaleReason
  /** The rotation it searched from, when yours changed */
  searchedFrom?: readonly RotationWordStep[]
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      sx={{
        ...insetSx,
        px: 1.5,
        py: 1.25,
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr)',
        columnGap: 1,
        rowGap: 0.75,
        alignItems: 'start',
      }}
    >
      <HistoryRoundedIcon
        sx={{ fontSize: 18, color: 'text.secondary', mt: 0.125 }}
      />
      <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
        {reason === 'used'
          ? t(
              'teamOpt.search.staleUsed',
              'From your last search: you’ve since used one of its rotations. Search again to search from it.'
            )
          : reason === 'rotation'
            ? t(
                'teamOpt.search.staleRotation',
                'From your last search, before your rotation changed. Search again to search from the one you have now.'
              )
            : reason === 'builds'
              ? t(
                  'teamOpt.search.staleBuilds',
                  'From your last search, before the builds changed: its gains are against the earlier builds. Search again to refresh it.'
                )
              : t(
                  'teamOpt.search.staleSettings',
                  'From your last search, before the rotation’s timing settings changed. Search again to refresh it.'
                )}
      </Typography>
      {searchedFrom && (
        <Box sx={{ gridColumn: 2, display: 'grid', gap: 0.5, minWidth: 0 }}>
          <Typography sx={type.label}>
            {t('teamOpt.search.searchedFrom', 'It searched from')}
          </Typography>
          <RotationView steps={searchedFrom} compact />
        </Box>
      )}
    </Box>
  )
}

/** A group of better rotations: what they are, and what their gains are against */
function GroupHead({
  title,
  note,
  checked,
  divided,
}: {
  title: string
  note: string
  /** Rotations with builds of their own */
  checked?: boolean
  /** Under the fold that opened it */
  divided?: boolean
}) {
  return (
    <Box
      sx={{
        ...numSx,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        minHeight: 38,
        px: 0.25,
        borderTop: divided ? hairline : undefined,
      }}
    >
      <Box
        component="span"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          flexGrow: 1,
          fontSize: 13,
          fontWeight: 500,
          color: 'text.secondary',
        }}
      >
        {checked && (
          <CheckCircleRoundedIcon
            sx={{ fontSize: 15, color: 'success.main' }}
          />
        )}
        {title}
      </Box>
      <Box
        component="span"
        sx={{ fontSize: 12, color: 'text.secondary', whiteSpace: 'nowrap' }}
      >
        {note}
      </Box>
    </Box>
  )
}

/**
 * The time limit's bar: the browser fills it over the time left (nothing re-renders per tick),
 * and it runs to the end when the search ends
 */
function TimeBar({
  run,
  running,
  stopped,
}: {
  run: SearchRun
  running: boolean
  /** Stopped by hand: the bar stays where it was */
  stopped: boolean
}) {
  const bar = useRef<HTMLDivElement>(null)
  const last = useRef<string>()
  useLayoutEffect(() => {
    const el = bar.current
    if (!el || typeof el.animate !== 'function') return undefined
    if (!running && stopped) {
      const at = Math.min(
        1,
        Math.max(0, ((run.end ?? Date.now()) - run.start) / (run.budget * 1000))
      )
      el.style.transform = last.current ?? `scaleX(${at})`
      last.current = undefined
      return undefined
    }
    el.style.transform = ''
    if (!running) {
      if (last.current && !reducedMotion())
        el.animate([{ transform: last.current }, { transform: 'scaleX(1)' }], {
          duration: 280,
          easing: tokens.ease,
        })
      last.current = undefined
      return undefined
    }
    const total = run.budget * 1000
    const from = Math.min(1, Math.max(0, (Date.now() - run.start) / total))
    const fill = el.animate(
      [{ transform: `scaleX(${from})` }, { transform: 'scaleX(1)' }],
      {
        duration: Math.max(0, total * (1 - from)),
        easing: 'linear',
        fill: 'forwards',
      }
    )
    return () => {
      last.current = getComputedStyle(el).transform
      fill.cancel()
    }
  }, [running, run, stopped])
  return (
    <Box
      sx={{
        height: 4,
        borderRadius: 999,
        overflow: 'hidden',
        bgcolor: alpha(giTokens.parchment, 0.08),
      }}
    >
      <Box
        ref={bar}
        sx={{
          height: '100%',
          borderRadius: 999,
          bgcolor: tokens.gold,
          transformOrigin: 'left',
          transform: 'scaleX(1)',
          willChange: 'transform',
        }}
      />
    </Box>
  )
}

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The time taken (and the limit, while it runs): only this re-renders each second */
function Clock({ run, running }: { run: SearchRun; running: boolean }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return undefined
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])
  const taken = ((running ? now : (run.end ?? now)) - run.start) / 1000
  return (
    <Box component="span" sx={{ ...numSx, whiteSpace: 'nowrap' }}>
      {clock(taken)}
      {running && ` / ${clock(run.budget)}`}
    </Box>
  )
}
