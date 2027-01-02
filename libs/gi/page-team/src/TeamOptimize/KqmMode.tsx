import {
  Fold,
  InfoTooltipInline,
  LeftToRight,
  SuspenseTooltip,
} from '@genshin-optimizer/common/ui'
import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import {
  isFavonius,
  withRotationInputs,
} from '@genshin-optimizer/engine/energy'
import type { FightEnemy, FightTeam } from '@genshin-optimizer/engine/fight'
import {
  appliedStygianPreset,
  MOONGECKO_BOSS,
  startsWithoutEnergy,
} from '@genshin-optimizer/engine/fight'
import type {
  KqmLevel,
  KqmResult,
  KqmTeamOption,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  KQM_ER_DEFAULT,
  KQM_LEVEL,
  KQM_TALENT_DEFAULT,
  kqmAutomaticCalculator,
  kqmBuildThreads,
  kqmBuildThreadsAuto,
  kqmBuildThreadsMax,
  kqmConstellation,
  kqmDefaultExcludedWeapons,
  kqmEnergyRequirement,
  kqmExcludedWeapons,
  kqmHasEnergyRequirement,
  kqmLevels,
  kqmLockedSets,
  kqmLockedWeapons,
  kqmMemberConstellation,
  kqmMemberLevel,
  kqmMemberStandard,
  kqmTalentLevel,
  kqmTeamOverrides,
  kqmWeapons,
  setKqmBuildThreads,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptResult } from '@genshin-optimizer/engine/optimizers/team'
import type { RotationWait } from '@genshin-optimizer/engine/sim'
import type {
  FightApplications,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  TeamOpt,
  TeamOptEnergyCalculator,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import {
  DatabaseContext,
  useDatabase,
  useDBMeta,
  useTeam,
} from '@genshin-optimizer/gi/db-ui'
import { useIsRightToLeft, useSimText } from '@genshin-optimizer/gi/i18n'
import { handSetCadences } from '@genshin-optimizer/gi/rotation-search'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { fightTeamOf } from '@genshin-optimizer/gi/team-play'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import type { RunEnemy, TeamData } from '@genshin-optimizer/gi/ui'
import {
  CharacterName,
  EnemyChange,
  EnemyDefeatTime,
  EnemySummary,
  levelText,
  partyMoveSx,
  sameRunEnemy,
  useMemberDrag,
} from '@genshin-optimizer/gi/ui'
import { useCounted } from '@genshin-optimizer/gi/usage'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined'
import CloseIcon from '@mui/icons-material/Close'
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import {
  Alert,
  alpha,
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Drawer,
  IconButton,
  InputAdornment,
  MenuItem,
  Select,
  type SxProps,
  TextField,
  type Theme,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import {
  type ReactNode,
  startTransition,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { EnemySetup } from '../Enemy/EnemySetup'
import { EnemyScopeContext, kqmEnemyTeam } from '../Enemy/enemyScope'
import { FightTimeline } from '../Enemy/FightTimeline'
import { MemberGrip } from '../Members/MemberGrip'
import {
  BentoGrid,
  memberTileSx,
  TileArt,
  tileInSx,
  tileStrip,
  tileSx,
} from './bento'
import { BestTeamsButton } from './bestTeams/BestTeamsButton'
import { useCalculateOnOpen } from './calculateOnOpen'
import { DamageShare } from './DamageShare'
import { kqmEnergyEstimate } from './energyEstimate'
import { useCocoonEvaluations } from './fightHooks'
import {
  formatRateFull,
  formatRateShort,
  formatShare,
  localizeDecimal,
} from './format'
import { KqmBuildGear, KqmGearIcons, KqmRollLine } from './KqmBuildView'
import { KqmPool, KqmSetChooser, KqmWeaponChooser } from './KqmChoosers'
import { KqmCompare, kqmPicksOf } from './KqmComparison'
import type { EnergyFight } from './KqmEnergyCalculator'
import { KqmEnergyCalculator } from './KqmEnergyCalculator'
import { KqmMemberLock } from './KqmMemberLock'
import { KqmShareMenu } from './KqmShareMenu'
import { KqmSheet } from './KqmSheet'
import {
  KqmArtifactStandard,
  KqmMemberStandard,
  kqmStandardName,
  kqmStandardsMixed,
  kqmStandardText,
} from './KqmStandard'
import { KqmTopTeams } from './KqmTopTeams'
import {
  kqmEnergyRotationKey,
  kqmEnergyUpdate,
  kqmRotationEnergyInBackground,
  teamCalculator,
} from './kqmEnergy'
import { kqmMemberLevels } from './kqmShownBuilds'
import { LiveTotal } from './LiveTotal'
import { type Live, useLive, useNewLive, useWhenCalm } from './livePick'
import { MemberAvatar } from './MemberAvatar'
import { MemberStatsDialog } from './MemberStatsDialog'
import { ConsBadge, erPillSx, LevelBadge } from './memberBadges'
import {
  AnimatedNumber,
  DrawnCheck,
  ease,
  finePointer,
  ProgressBeam,
  reducedMotion,
  sheenOnceSx,
} from './motion'
import { useOverrideDetails } from './ResultDetails'
import { ResultLayoutSwitch } from './ResultLayoutSwitch'
import { elementColor } from './RunMembers'
import { useResultView } from './resultView'
import { conditionsKey } from './rotationConditionsStore'
import { enemyPrint, isReplayDue } from './rotationReplay'
import {
  kqmRotationId,
  playedRotationKey,
  useAppliedRotation,
  useRotationSettings,
} from './rotationStore'
import { staminaWaitsText } from './staminaWaits'
import { ViewStatsButton } from './TeamOptResults'
import { memberAccents, TeamShareRows } from './TeamShare'
import {
  FieldLabel,
  focusSx,
  hairline,
  insetSx,
  numSx,
  quickSx,
  Segmented,
  StepTitle,
  SubsectionLevel,
  smallLabelSx,
  subsectionSx,
  tokens,
  type,
} from './ui'
import { useAhead } from './useAhead'
import {
  type KqmRotation,
  kqmShownFor,
  setKqmShownView,
  useKqmProgress,
} from './useKqmRun'
import { useStartWhenReady } from './useStartWhenReady'
import type { SetTeamOpt, TeamOptUpdate } from './useTeamOpt'

/**
 * A member row's columns: name, constellation, artifacts, minimum ER (one line from `sm`; phones:
 * the name above the fields)
 */
const memberGrid = {
  display: 'grid',
  alignItems: 'center',
  columnGap: { xs: 1, sm: 1.5 },
  rowGap: 1,
  gridTemplateColumns: {
    // (phones: room for "ER 139.8 %" whole)
    xs: '70px minmax(0, 1fr) 122px',
    sm: 'minmax(120px, 1fr) 84px 124px 128px',
  },
  gridTemplateAreas: {
    xs: '"name name name" "cons arts er"',
    sm: '"name cons arts er"',
  },
} as const

/** A compact outlined field: 36 px tall, tabular numbers */
const compactFieldSx = {
  '& .MuiInputBase-root': { fontSize: 14 },
  '& .MuiInputBase-input': { py: 0.875, ...numSx },
  '& .MuiSelect-select': { py: 0.875, ...numSx },
} as const

type RotationWorked = {
  for: string
  replayKey: string
  energy?: RotationEnergy
  rotationTime?: number
}
const workedReplays = new WeakMap<
  ArtCharDatabase,
  Map<string, { key: string; sources: unknown[]; worked: RotationWorked }>
>()
const replaySources = (database: ArtCharDatabase, teamId: string) => [
  database.teams.get(teamId),
  ...teamOptMembers(database, teamId).flatMap((m) => [
    m.teamChar,
    database.weapons.get(m.weaponId),
    ...Object.values(m.artifactIds).map((id) =>
      id ? database.arts.get(id) : undefined
    ),
  ]),
]
function cachedReplay(database: ArtCharDatabase, teamId: string, key: string) {
  const hit = workedReplays.get(database)?.get(teamId)
  if (!hit || hit.key !== key) return undefined
  const sources = replaySources(database, teamId)
  return sources.length === hit.sources.length &&
    sources.every((s, i) => s === hit.sources[i])
    ? hit.worked
    : undefined
}

/**
 * The ER calculator's inputs as KQM plays the written rotation (at its constellations, see
 * `energyFromRotation`): worked out after the panel shows (it is a full replay), again when the
 * rotation, the members, their constellations or the Burst cadence change. Nothing written:
 * undefined.
 */
function useRotationEnergy(
  teamId: string,
  members: TeamOptMember[],
  teamOpt: TeamOpt
): {
  text: string
  /**
   * The rotation as played: its text, opener and timing settings (an opener or timing change is
   * a new rotation too); empty: nothing written
   */
  rotation: string
  energy?: RotationEnergy
  for?: string
  /** The rotation's length as KQM plays it (s): what the inputs above are per */
  rotationTime?: number
} {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const { i18n } = useTranslation()
  // (with the rotation text it was worked out for: a newer text's is still on its way)
  const [worked, setWorked] = useState<RotationWorked>()
  const latest = useRef({ teamOpt, members })
  latest.current = { teamOpt, members }
  const text = useAppliedRotation(kqmRotationId(teamId))
  const team = useTeam(teamId)
  const constellations = JSON.stringify(
    members.map((m) => kqmMemberConstellation(m.characterKey, teamOpt.kqm))
  )
  // (not the saved Burst cadence: the replay measures it from the rotation, `measuredEnergy`)
  const keys = members.map((m) => m.characterKey).join()
  // (each member's KQM weapons as candidates, as a run plays them: an energy weapon's refunds are
  // counted for the weapon a build holds)
  const weapons = JSON.stringify(
    members.map((m) =>
      kqmWeapons(m.characterKey, teamOpt.kqm).map((w) => w.key)
    )
  )
  // (the opener and the timing settings too: the replay plays them)
  const { opener, timing, frameData } = useRotationSettings(
    kqmRotationId(teamId)
  )
  const rotation = kqmEnergyRotationKey(
    playedRotationKey(text, opener, timing, frameData),
    teamOpt,
    team
  )
  // (with the Burst cadences set by hand on their chips: the replay plays them, measures the rest)
  const handSet = handSetCadences(teamOpt.kqm?.energyCalculator)
  const replayKey = JSON.stringify([
    gender,
    i18n?.language,
    rotation,
    constellations,
    keys,
    weapons,
    handSet,
    enemyPrint(team, true),
  ])
  // (shown again with nothing it reads changed: the last replay at once)
  const [cached] = useState(() =>
    rotation ? cachedReplay(database, teamId, replayKey) : undefined
  )
  const shown =
    worked?.replayKey === replayKey
      ? worked
      : cached?.replayKey === replayKey
        ? cached
        : undefined
  useEffect(() => {
    if (!rotation) {
      setWorked(undefined)
      return
    }
    const hit = cachedReplay(database, teamId, replayKey)
    if (hit) {
      setWorked(hit)
      return
    }
    let cancelled = false
    let cancelReplay = () => {}
    const run = () => {
      const job = kqmRotationEnergyInBackground(
        database,
        gender,
        i18n,
        teamId,
        latest.current.teamOpt,
        latest.current.members,
        undefined,
        handSetCadences(latest.current.teamOpt.kqm?.energyCalculator)
      )
      cancelReplay = job.cancel
      void job.result.then(({ energy: next, rotationTime: seconds }) => {
        if (cancelled) return
        const result = {
          for: rotation,
          replayKey,
          energy: next,
          rotationTime: seconds,
        }
        const byTeam = workedReplays.get(database) ?? new Map()
        workedReplays.set(database, byTeam)
        byTeam.set(teamId, {
          key: replayKey,
          sources: replaySources(database, teamId),
          worked: result,
        })
        startTransition(() => setWorked(result))
      })
    }
    // (after the page paints: a full replay, in a background worker)
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(run, { timeout: 1000 })
      return () => {
        cancelled = true
        cancelIdleCallback(id)
        cancelReplay()
      }
    }
    const id = setTimeout(run, 50)
    return () => {
      cancelled = true
      clearTimeout(id)
      cancelReplay()
    }
  }, [database, gender, i18n, teamId, rotation, replayKey])
  return {
    text,
    rotation,
    energy: shown?.energy,
    for: shown?.for,
    rotationTime: shown?.energy ? shown.rotationTime : undefined,
  }
}

/** KQM assumptions and equipment, saved with the team as they change. */
/** The talent level last picked on any team (localStorage): new teams start with it */
const TALENTS_KEY = 'kqm_talents_last'
function lastKqmTalents(): 9 | 10 | undefined {
  try {
    const value = globalThis.localStorage?.getItem(TALENTS_KEY)
    return value === '9' ? 9 : value === '10' ? 10 : undefined
  } catch {
    // (no storage: nothing remembered)
    return undefined
  }
}
function rememberKqmTalents(level: 9 | 10) {
  try {
    globalThis.localStorage?.setItem(TALENTS_KEY, `${level}`)
  } catch {
    // (no storage: the team keeps its own setting all the same)
  }
}

/** A run this tab lost before it ended (a reload), started at `startedAt` (`Date.now()`) */
export function KqmInterrupted({
  startedAt,
  hasResult,
  onClose,
}: {
  startedAt: number
  /** The setup's button reads Run again (there is a result), else Generate builds */
  hasResult: boolean
  onClose: () => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <Alert severity="warning" onClose={onClose}>
      {t('teamOpt.kqm.interrupted', {
        defaultValue:
          'The search started at {{time}} didn’t finish: the page was reloaded or closed while it ran. Press {{action}} to run it again.',
        time: new Date(startedAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        action: hasResult
          ? t('teamOpt.result.runAgain', 'Run again')
          : t('teamOpt.kqm.generateShort', 'Generate builds'),
      })}
    </Alert>
  )
}

/** Settings to change in place, all but their attacks (large; nothing in Setup changes them) */
const copyWithoutAttacks = ({ attacks, kqm, ...rest }: TeamOpt): TeamOpt => {
  const { attacks: kqmAttacks, ...settings } = kqm ?? {}
  return {
    ...structuredClone(rest),
    attacks,
    ...(kqm && {
      kqm: {
        ...(structuredClone(settings) as NonNullable<typeof kqm>),
        ...(kqmAttacks && { attacks: kqmAttacks }),
      },
    }),
  }
}

export function KqmSettings({
  disabled = false,
  active = true,
  hasResult = false,
  runEr,
  runBuilds,
  canRun,
  onStart,
  teamId,
  members,
  teamData,
  teamOpt: savedTeamOpt,
  setTeamOpt: saveTeamOpt,
  fight,
  onMove,
}: {
  /** Puts the members in another order (`useMemberDrag`) */
  onMove?: (members: string[]) => boolean
  /** The builds shown, in their fight (a Stygian boss: how long they take to defeat it) */
  fight?: FightTeam
  disabled?: boolean
  active?: boolean
  /** There are results: its action runs again */
  hasResult?: boolean
  /** The result's ER, when it is for this setup: what its builds need */
  runEr?: KqmResult['energyRecharge']
  /** The last run's builds (for this setup or not): where Custom's rolls start */
  runBuilds?: KqmResult['builds']
  canRun: boolean
  onStart: (settings: TeamOpt) => void
  teamId: string
  members: TeamOptMember[]
  teamData: TeamData | undefined
  teamOpt: TeamOpt
  setTeamOpt: SetTeamOpt
}) {
  const { t } = useTranslation('page_team')
  const simText = useSimText()
  const database = useDatabase()
  const { gender } = useDBMeta()
  const titleId = useId()
  const { partyProps, gripProps, headProps, movable } = useMemberDrag({
    ids: members.map((m) => m.teamCharId),
    onMove: disabled ? undefined : onMove,
  })
  const [tab, setTab] = useState(0)
  useCounted('kqm-weapons', tab === 1)
  useCounted('kqm-sets', tab === 2)
  // (a choice shows here at once; the team is saved, and the page around follows, once they pause)
  const [teamOpt, changeTeamOpt, saveChanges] = useAhead(
    savedTeamOpt,
    saveTeamOpt,
    copyWithoutAttacks
  )
  const setTeamOpt = useCallback<SetTeamOpt>(
    (update, byItself) =>
      byItself
        ? startTransition(() => saveTeamOpt(update, true))
        : changeTeamOpt(update),
    [saveTeamOpt, changeTeamOpt]
  )
  const kqm = teamOpt.kqm ?? defaultTeamOptKqm
  const memberKeys = useMemo(
    () => members.map((m) => m.characterKey),
    [members]
  )
  // a team never set to a talent level takes the one last picked on any team (else KQM's 10)
  const unsetTalents = teamOpt.kqm?.talents === undefined
  useEffect(() => {
    if (!unsetTalents || disabled) return
    const last = lastKqmTalents()
    if (!last || last === KQM_TALENT_DEFAULT) return
    setTeamOpt((o) => {
      const settings = (o.kqm ??= { ...defaultTeamOptKqm })
      if (settings.talents === undefined) settings.talents = last
    }, true)
  }, [unsetTalents, disabled, setTeamOpt])
  const countContainer = useRef<HTMLSpanElement>(null)
  // every member gets a KQM build (the KQM standard is for the whole team)
  const optimized = members
  const [calculatorInputs, setCalculatorDraft] = useState(() =>
    structuredClone(
      teamCalculator(members, teamOpt, teamOpt.kqm?.energyCalculator)
    )
  )
  // (the written rotation fills in the inputs not set by hand)
  const {
    rotation: writtenRotation,
    energy: rotationEnergy,
    for: energyFor,
    rotationTime: playedTime,
  } = useRotationEnergy(teamId, members, teamOpt)
  // The rotation length above is shared by both workflows and the ER calculator; with a written
  // rotation, the length KQM plays it at (the inputs it fills in are per that rotation, as in the
  // run)
  const rotationTime = playedTime ?? teamOpt.rotationTime ?? 20
  const automatic = kqm.energySource === 'calculator'
  // (the written rotation's energy: worked out for the rotation as it is now, or on its way)
  const energyReady =
    !!writtenRotation && energyFor === writtenRotation && !!rotationEnergy
  const energyUpdating = !!writtenRotation && energyFor !== writtenRotation
  // Automatic ER: the calculator worked out from the rotation alone, as the sync below saves it
  const automaticOf = useCallback(
    (settings: TeamOpt) => {
      const calculator = kqmAutomaticCalculator(
        members,
        settings,
        energyReady ? rotationEnergy : undefined,
        (energyReady && playedTime) || (settings.rotationTime ?? 20)
      )
      if (!writtenRotation) {
        delete calculator.opening
        delete calculator.timeline
      }
      return calculator
    },
    [members, energyReady, rotationEnergy, playedTime, writtenRotation]
  )
  const automaticCalculator = useMemo(
    () => automaticOf(teamOpt),
    [automaticOf, teamOpt]
  )
  // Manual ER's calculator: changed by hand (the written rotation fills in the rest)
  const calculatorDraft = useMemo(() => {
    const settings = {
      ...teamCalculator(members, teamOpt, calculatorInputs, rotationEnergy),
      rotationTime,
    }
    if (!rotationEnergy) delete settings.timeline
    return settings
  }, [members, teamOpt, calculatorInputs, rotationTime, rotationEnergy])
  const shownCalculator = automatic ? automaticCalculator : calculatorDraft
  const [calculatorDirty, setCalculatorDirty] = useState(false)
  // (recomputed when the calculator or the KQM weapons change, not on every keystroke; the same
  // estimate as the calculator shows)
  const calculatorEstimate = useMemo(
    () =>
      kqmEnergyEstimate(
        members.map((m) => m.characterKey),
        shownCalculator,
        kqm
      ),
    [members, shownCalculator, kqm]
  )
  const automaticTargets = useMemo(
    () =>
      automatic
        ? calculatorEstimate.targets
        : kqmEnergyEstimate(memberKeys, automaticCalculator, kqm).targets,
    [automatic, calculatorEstimate, memberKeys, automaticCalculator, kqm]
  )
  /**
   * Automatic ER: the rotation's targets as it is now, at once (still being worked out: the sync
   * writes them once they are)
   */
  const toAuto = () => {
    setTeamOpt((o) => {
      const settings = (o.kqm ??= { ...defaultTeamOptKqm })
      settings.energySource = 'calculator'
      if (energyUpdating) return
      settings.energyCalculator = structuredClone(automaticCalculator)
      settings.energyRecharge = { ...automaticTargets }
      if (energyReady) settings.energyRotation = writtenRotation
    })
    setCalculatorDirty(false)
  }
  /**
   * Automatic ER: what it keeps set by hand changed (a weapon card's Favonius count given back to
   * the rotation), its calculator and targets saved at once (the sync saves one calculator once)
   */
  const handSetChange = useCallback(
    (
      update: (settings: TeamOptEnergyCalculator) => TeamOptEnergyCalculator
    ): TeamOptUpdate =>
      (o) => {
        const settings = (o.kqm ??= { ...defaultTeamOptKqm })
        if (!settings.energyCalculator) return
        const next = update(settings.energyCalculator)
        if (energyUpdating) {
          settings.energyCalculator = next
          return
        }
        const calculator = automaticOf({
          ...o,
          kqm: { ...settings, energyCalculator: next },
        })
        settings.energyCalculator = calculator
        settings.energyRecharge = kqmEnergyEstimate(
          memberKeys,
          calculator,
          settings
        ).targets
      },
    [energyUpdating, automaticOf, memberKeys]
  )
  /** Automatic ER's fight settings, kept on the team: the sync works the targets out again */
  const setFight = (fight: EnergyFight) =>
    setTeamOpt((o) => {
      const settings = (o.kqm ??= { ...defaultTeamOptKqm })
      settings.energyCalculator = {
        ...(settings.energyCalculator ?? structuredClone(automaticCalculator)),
        ...fight,
      }
    })
  /** Manual ER: the targets typed below (they start from the calculator's) */
  const toManual = () =>
    setTeamOpt((o) => {
      const settings = (o.kqm ??= { ...defaultTeamOptKqm })
      settings.energySource = 'manual'
    })
  /** Manual ER's calculator applied: its targets become the ones typed below */
  const applyCalculator = () => {
    const targets = calculatorEstimate.targets
    setTeamOpt((o) => {
      const settings = (o.kqm ??= { ...defaultTeamOptKqm })
      settings.energySource = 'manual'
      settings.energyCalculator = structuredClone(calculatorDraft)
      settings.energyRecharge = { ...targets }
    })
    setErText(
      Object.fromEntries(
        members.map(({ characterKey }) => [
          characterKey,
          kqmEnergyRequirement(
            { energyRecharge: targets },
            characterKey
          ).toString(),
        ])
      )
    )
    setCalculatorDirty(false)
    setTab(0)
  }
  const leaveCalculator = () => {
    setCalculatorDraft(
      structuredClone(teamCalculator(members, teamOpt, kqm.energyCalculator))
    )
    setCalculatorDirty(false)
    setTab(0)
  }
  const missingWeapons = useMemo(
    () => optimized.filter((m) => !kqmWeapons(m.characterKey, kqm).length),
    [optimized, kqm]
  )
  // (Favonius triggers on CRIT hits: the estimate assumes a CRIT Rate, each build has its own)
  const favoniusInPlay = useMemo(
    () =>
      members.some((m) =>
        kqmWeapons(m.characterKey, kqm).some((w) => isFavonius(w.key))
      ),
    [members, kqm]
  )
  const [erText, setErText] = useState<Partial<Record<CharacterKey, string>>>(
    () =>
      Object.fromEntries(
        members.map(({ characterKey }) => [
          characterKey,
          kqmEnergyRequirement(teamOpt.kqm, characterKey).toString(),
        ])
      )
  )
  // a target typed below 100% (an empty field is the 100% default, no requirement)
  const erTextInvalid = (text = '') =>
    !!text.trim() && !kqmHasEnergyRequirement(Number(text.replace(',', '.')))
  const missingEr = members.filter((m) => erTextInvalid(erText[m.characterKey]))
  const openingAtZero =
    kqm.energySource !== 'manual' &&
    energyFor === writtenRotation &&
    Object.values(calculatorEstimate.opening ?? {}).some(
      (check) => check.castTime === 0 && !Number.isFinite(check.required)
    )
  // (Automatic ER still being worked out for the rotation: its targets are the last rotation's; a
  // team that has set neither gets it once it is)
  const erUpdating = (automatic || !kqm.energySource) && energyUpdating
  const blocked =
    !optimized.length ||
    !!missingWeapons.length ||
    !!missingEr.length ||
    openingAtZero ||
    erUpdating
  const setEr = (characterKey: CharacterKey, text: string) => {
    setErText((previous) => ({ ...previous, [characterKey]: text }))
    const value = text.trim() ? Number(text.replace(',', '.')) : undefined
    setTeamOpt((o) => {
      const settings = (o.kqm ??= { ...defaultTeamOptKqm })
      const requirements = (settings.energyRecharge ??= {})
      if (kqmHasEnergyRequirement(value)) requirements[characterKey] = value
      else delete requirements[characterKey]
    })
  }
  const appliedEr = teamOpt.kqm?.energyRecharge
  const erSource = teamOpt.kqm?.energySource
  useEffect(() => {
    if (erSource !== 'calculator') return
    const applied = members.map(
      ({ characterKey }) =>
        [
          characterKey,
          kqmEnergyRequirement(
            { energyRecharge: appliedEr },
            characterKey
          ).toString(),
        ] as const
    )
    // (saved again with the same ones: nothing to draw)
    startTransition(() =>
      setErText((shown) =>
        applied.every(([key, text]) => shown[key] === text) &&
        Object.keys(shown).length === applied.length
          ? shown
          : Object.fromEntries(applied)
      )
    )
  }, [appliedEr, erSource, members])
  // Applied ER targets stay current when the common rotation length or the written rotation's
  // inputs change. They also apply by themselves: with a written rotation (its energy worked
  // out), for a team that has not typed its own, and whenever the rotation is saved or changed
  // (over ones typed by hand: those were for the rotation before)
  const lastWritten = useRef<string>()
  useEffect(() => {
    const written = writtenRotation
    const update = kqmEnergyUpdate({
      members,
      teamOpt,
      written,
      ready: !!written && energyFor === written && !!rotationEnergy,
      updating: !!written && energyFor !== written,
      rotationEnergy,
      playedTime,
    })
    if (!update) return
    // (written once per change: if the saved settings come back different, e.g. a value the
    // database does not keep, the same inputs are not written again, or it would loop)
    if (update.key !== undefined) {
      if (
        update.key === lastWritten.current &&
        (!update.kqm.energyRotation ||
          update.kqm.energyRotation === teamOpt.kqm?.energyRotation)
      )
        return
      lastWritten.current = update.key
    }
    setTeamOpt((o) => {
      o.kqm = { ...(o.kqm ?? defaultTeamOptKqm), ...update.kqm }
    }, true)
  }, [
    teamOpt,
    members,
    setTeamOpt,
    rotationEnergy,
    energyFor,
    writtenRotation,
    playedTime,
  ])
  // (Run right after a change: with the ER it asks for, still to be worked out)
  const team = useTeam(teamId)
  const [starting, start] = useStartWhenReady({
    ready: () => team === database.teams.get(teamId) && !erUpdating,
    can: canRun && !disabled && !blocked && !calculatorDirty,
    start: () => onStart(teamOpt),
  })
  useCalculateOnOpen(teamId, {
    tab: 'kqm',
    isIdle: !hasResult && !disabled,
    can: canRun && !blocked,
    // (its ER and how often each Burst is used are worked out, and the rotation is played with them)
    isSettled: () =>
      team === database.teams.get(teamId) &&
      !!kqm.energySource &&
      !isReplayDue(database, teamId, true),
    start,
  })
  const problem = !canRun
    ? t('teamOpt.kqm.addAttacks', 'Add rotation attacks above')
    : !optimized.length
      ? t('teamOpt.empty.title', 'Add the team’s members first')
      : missingWeapons.length
        ? t('teamOpt.kqm.noWeaponsShort', 'Select weapons')
        : erUpdating
          ? t('teamOpt.kqm.erUpdating', 'Working out ER for the rotation…')
          : calculatorDirty
            ? t('teamOpt.kqm.calc.review', 'Apply ER changes')
            : openingAtZero
              ? t(
                  'teamOpt.kqm.calc.openingAtZero',
                  'Add energy before the first Burst'
                )
              : missingEr.length
                ? t('teamOpt.kqm.erInvalidShort', {
                    defaultValue: '{{count}} ER targets below 100%',
                    count: missingEr.length,
                  })
                : ''
  // the first problem is ER targets below 100%: one click sets them to 100% (no requirement)
  const problemIsEr =
    !!canRun &&
    !!optimized.length &&
    !missingWeapons.length &&
    !openingAtZero &&
    !erUpdating &&
    !calculatorDirty &&
    !!missingEr.length
  const fillMissingEr = () => {
    for (const { characterKey } of missingEr) setEr(characterKey, '100')
  }
  const closePanel = () => (tab === 3 ? leaveCalculator() : setTab(0))
  // (the drawer keeps its content while it slides out)
  const lastTab = useRef(tab || 1)
  if (tab) lastTab.current = tab
  const panelTab = tab || lastTab.current
  const panelTitle =
    panelTab === 1
      ? t('teamOpt.kqm.weaponsList', 'Weapons')
      : panelTab === 2
        ? t('teamOpt.kqm.sets', 'Artifact sets')
        : t('teamOpt.kqm.calc.tab', 'ER calculator')
  const panelInfo =
    panelTab === 1
      ? t(
          'teamOpt.kqm.weaponHelp',
          'Select weapons to compare. Adjust refinement, effects and energy contribution below each weapon.'
        )
      : panelTab === 2
        ? t(
            'teamOpt.kqm.setHelp',
            'Choose sets and configure their effects for each member. Their existing set rules still apply. Clear all to compare without a set bonus.'
          )
        : t(
            'teamOpt.kqm.calc.intro',
            'Confirm skill uses, particle catching and field time for one rotation. ER is calculated for the whole team, then applied to KQM. Extra energy from abilities or effects goes in Bonus flat energy.'
          )
  return (
    <Box
      component="fieldset"
      id={`kqm-settings-${teamId}`}
      disabled={disabled}
      aria-labelledby={titleId}
      sx={{
        border: 0,
        m: 0,
        p: { xs: 1, sm: 2 },
        minWidth: 0,
        scrollMarginTop: 88,
        opacity: disabled ? 0.55 : 1,
        pointerEvents: disabled ? 'none' : undefined,
        transition: 'opacity .18s',
      }}
    >
      {/* the title and its rules; the one main action, with what still blocks it */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 2,
          rowGap: 1.5,
          mb: 2,
        }}
      >
        <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
          <StepTitle step={2} id={titleId}>
            {t('teamOpt.kqm.setupStep', 'Setup')}
          </StepTitle>
          <KqmAssumptions
            levels={memberKeys.map((k) => kqmMemberLevel(k, kqm))}
            talents={kqmTalentLevel(kqm)}
            standard={kqmStandardText(t, kqm, memberKeys)}
          />
        </Box>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.25,
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            ml: 'auto',
          }}
        >
          {!!problem && (
            <Box
              role="status"
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                fontSize: 13,
                color: 'warning.main',
              }}
            >
              <WarningAmberRoundedIcon sx={{ fontSize: 16 }} />
              <span>{problem}</span>
              {problemIsEr && (
                <Button
                  size="small"
                  variant="contained"
                  color="warning"
                  onClick={fillMissingEr}
                  sx={{ minWidth: 0, px: 1, py: 0.25, ml: 0.25 }}
                >
                  {t('teamOpt.kqm.erFill', 'Set 100%')}
                </Button>
              )}
            </Box>
          )}
          <KqmThreads />
          {/* juanlab: find the best teams */}
          <BestTeamsButton teamId={teamId} kqm disabled={disabled} />
          <Button
            variant="contained"
            disabled={
              disabled || !canRun || blocked || calculatorDirty || starting
            }
            endIcon={<ArrowForwardIcon />}
            sx={{ ...giCtaSx, minHeight: 38, px: 2.25 }}
            onClick={() => {
              setTab(0)
              saveChanges()
              start()
            }}
          >
            {hasResult
              ? t('teamOpt.result.runAgain', 'Run again')
              : t('teamOpt.kqm.generateShort', 'Generate builds')}
          </Button>
        </Box>
      </Box>

      {/* the members (their constellation and the Energy Recharge each needs) and, beside them on
          wide screens, the enemy the builds are made for */}
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          alignItems: 'stretch',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            lg: 'minmax(0, 1.4fr) minmax(340px, 1fr)',
          },
        }}
      >
        {/* one row per member: its build, constellation and the Energy Recharge it needs */}
        <Box sx={{ ...insetSx, overflow: 'hidden' }}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 1,
              pl: 1.5,
              pr: 1,
              py: 0.75,
              minHeight: 48,
              borderBottom: hairline,
            }}
          >
            <Typography
              component="h3"
              sx={{
                ...type.title,
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                flexGrow: 1,
              }}
            >
              {t('teamOpt.kqm.membersAll', 'Members')}
              <InfoTooltipInline
                title={t('teamOpt.kqm.membersAllHelpLevels', {
                  defaultValue:
                    'Every member gets a KQM build at the level and constellation shown: the talent levels set here, five +20 artifacts at the standard set here ({{standard}}).',
                  standard: kqmStandardText(t, kqm, memberKeys),
                })}
              />
            </Typography>
            <Box
              sx={{ display: 'flex', alignItems: 'center', gap: 1, mr: 0.5 }}
            >
              <FieldLabel
                tip={t(
                  'teamOpt.kqm.talentsTipStandard',
                  'Every member’s talent levels (normal attack, skill, burst; constellations add theirs on top). KQM Standards use 10/10/10. Your last pick is used for new teams.'
                )}
              >
                {t('teamOpt.kqm.talents', 'Talents')}
              </FieldLabel>
              <Segmented
                size="small"
                value={kqmTalentLevel(kqm)}
                aria-label={t('teamOpt.kqm.talents', 'Talents')}
                options={[9, 10].map((level) => ({
                  value: level as 9 | 10,
                  label: `${level}/${level}/${level}`,
                }))}
                onChange={(level) => {
                  // (saved on the team, and remembered for teams not set yet)
                  rememberKqmTalents(level)
                  setTeamOpt((o) => {
                    const settings = (o.kqm ??= { ...defaultTeamOptKqm })
                    settings.talents = level
                  })
                }}
              />
            </Box>
            <KqmArtifactStandard
              kqm={kqm}
              members={memberKeys}
              builds={runBuilds}
              setTeamOpt={setTeamOpt}
            />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <FieldLabel
                tip={t(
                  'teamOpt.kqm.energyModeTip',
                  'Automatic: the ER calculator works out each member’s minimum ER from the rotation, again for each weapon a build tries (Favonius and other energy weapons counted). Manual: the targets you type below.'
                )}
              >
                {t('teamOpt.energy.mode', 'ER')}
              </FieldLabel>
              <Segmented
                size="small"
                aria-label={t('teamOpt.energy.modeLabel', 'ER requirements')}
                value={kqm.energySource === 'calculator' ? 'auto' : 'manual'}
                onChange={(value) => (value === 'auto' ? toAuto() : toManual())}
                options={[
                  {
                    value: 'auto',
                    label: t('teamOpt.energy.auto', 'Automatic'),
                  },
                  {
                    value: 'manual',
                    label: t('teamOpt.energy.manual', 'Manual'),
                  },
                ]}
              />
            </Box>
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              startIcon={<CalculateOutlinedIcon />}
              onClick={() => setTab(3)}
            >
              {t('teamOpt.kqm.calc.open', 'Calculate ER')}
            </Button>
          </Box>
          {/* column labels (phones: each field says what it is) */}
          <Box
            sx={{
              ...memberGrid,
              display: { xs: 'none', sm: 'grid' },
              px: 1.5,
              pt: 1,
            }}
          >
            <FieldLabel
              sx={{ gridArea: 'cons' }}
              tip={t(
                'teamOpt.kqm.consTip',
                'Constellation of this KQM build. KQM standard: C6 for 4★, C0 for 5★.'
              )}
            >
              {t('teamOpt.kqm.consColumn', 'Constellation')}
            </FieldLabel>
            <FieldLabel
              sx={{ gridArea: 'arts' }}
              tip={t(
                'teamOpt.kqm.artifactsColumnTipStandard',
                'This member’s artifacts: KQM Standard, a tier (Good, Great, Top, Perfect), or Custom: how many of its 45 rolls land on wanted stats. Artifacts above sets every member’s.'
              )}
            >
              {t('teamOpt.kqm.artifactsLabel', 'Artifacts')}
            </FieldLabel>
            <FieldLabel
              sx={{ gridArea: 'er', justifySelf: 'end' }}
              tip={t(
                'teamOpt.kqm.erHelp',
                'Total ER% each member needs, or calculate it for this rotation. 100% (the default) means no extra ER. The optimizer meets ER first, then uses the remaining rolls for damage.'
              )}
            >
              {t('teamOpt.kqm.minEr', 'Min ER')}
            </FieldLabel>
          </Box>
          <Box
            {...partyProps}
            sx={{
              ...partyMoveSx,
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr)',
            }}
          >
            {members.map(({ characterKey, teamCharId }) => {
              const text = erText[characterKey] ?? ''
              const invalid = erTextInvalid(text)
              const runMinimum = runEr?.[characterKey]?.minimum
              const estimate = kqmEnergyRequirement(kqm, characterKey)
              const built =
                runMinimum !== undefined &&
                Number.isFinite(runMinimum) &&
                Math.abs(runMinimum - estimate) >= 0.05
                  ? +runMinimum.toFixed(1)
                  : undefined
              // (marked only when the invalid targets are what blocks Generate)
              const missing =
                problemIsEr &&
                missingEr.some((m) => m.characterKey === characterKey)
              const cons = kqmMemberConstellation(characterKey, kqm)
              const standard = kqmConstellation(characterKey)
              return (
                <Box
                  key={characterKey}
                  sx={(theme) => ({
                    ...memberGrid,
                    position: 'relative',
                    px: 1.5,
                    py: 1,
                    borderTop: hairline,
                    '&:first-of-type': { borderTopColor: 'transparent' },
                    '[data-moving] > &&': { borderTopColor: tokens.hairline },
                    '&&[data-dragged]': { bgcolor: tokens.panel },
                    transition: 'background-color .15s',
                    // the member's element along its edge on hover
                    '&::before': {
                      content: '""',
                      position: 'absolute',
                      left: 0,
                      top: 8,
                      bottom: 8,
                      width: 2.5,
                      borderRadius: 1,
                      bgcolor: elementColor(theme, characterKey),
                      transform: 'scaleY(0)',
                      transition: `transform .25s ${ease.spring}`,
                    },
                    '& img': { transition: 'filter .2s' },
                    [finePointer]: {
                      '&:hover': { bgcolor: alpha(giTokens.parchment, 0.02) },
                      '&:hover::before': { transform: 'none' },
                      '&:hover img': { filter: 'brightness(1.12)' },
                    },
                  })}
                >
                  <Box
                    {...headProps(teamCharId)}
                    sx={{
                      gridArea: 'name',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.25,
                      minWidth: 0,
                      ...(movable && {
                        [finePointer]: { cursor: 'grab', userSelect: 'none' },
                      }),
                    }}
                  >
                    {members.length > 1 && (
                      <MemberGrip
                        characterKey={characterKey}
                        {...gripProps(teamCharId)}
                      />
                    )}
                    <MemberAvatar characterKey={characterKey} size={32} />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3 }}
                        noWrap
                      >
                        <CharacterName
                          characterKey={characterKey}
                          gender={gender}
                        />
                      </Typography>
                      <KqmLevelSelect
                        value={kqmMemberLevel(characterKey, kqm)}
                        characterKey={characterKey}
                        onChange={(value) =>
                          setTeamOpt((o) => {
                            const settings = (o.kqm ??= {
                              ...defaultTeamOptKqm,
                            })
                            const next = { ...(settings.levels ?? {}) }
                            if (value === KQM_LEVEL) delete next[characterKey]
                            else next[characterKey] = value
                            settings.levels = Object.keys(next).length
                              ? next
                              : undefined
                          })
                        }
                      />
                    </Box>
                    <Box sx={{ ml: 'auto', pl: 0.5, display: 'flex' }}>
                      <KqmMemberLock
                        compact
                        characterKey={characterKey}
                        members={members}
                        kqm={kqm}
                        setTeamOpt={setTeamOpt}
                      />
                    </Box>
                  </Box>
                  <Box sx={{ gridArea: 'cons', minWidth: 0 }}>
                    <KqmConstellationSelect
                      value={cons}
                      standard={standard}
                      characterKey={characterKey}
                      onChange={(value) =>
                        setTeamOpt((o) => {
                          const settings = (o.kqm ??= { ...defaultTeamOptKqm })
                          const next = { ...(settings.constellations ?? {}) }
                          if (value === standard) delete next[characterKey]
                          else next[characterKey] = value
                          settings.constellations = Object.keys(next).length
                            ? next
                            : undefined
                        })
                      }
                    />
                  </Box>
                  <Box sx={{ gridArea: 'arts', minWidth: 0 }}>
                    <KqmMemberStandard
                      characterKey={characterKey}
                      members={memberKeys}
                      kqm={kqm}
                      builds={runBuilds}
                      setTeamOpt={setTeamOpt}
                    />
                  </Box>
                  <Box sx={{ gridArea: 'er', minWidth: 0 }}>
                    {kqm.energySource === 'calculator' ? (
                      <Tooltip
                        arrow
                        title={
                          erUpdating
                            ? t(
                                'teamOpt.kqm.erUpdating',
                                'Working out ER for the rotation…'
                              )
                            : built !== undefined
                              ? t('teamOpt.kqm.erAutoBuilt', {
                                  defaultValue:
                                    'What the generated builds need, with their own weapons and CRIT Rate (Favonius triggers on CRIT hits). Estimated before the run: {{estimate}}%.',
                                  estimate,
                                })
                              : favoniusInPlay
                                ? t(
                                    'teamOpt.kqm.erAutoTargetFavonius',
                                    'Worked out by the ER calculator for this rotation, with Favonius at 50% CRIT Rate. The run works it out again with each build’s weapon and CRIT Rate. Choose Manual to type your own.'
                                  )
                                : t(
                                    'teamOpt.kqm.erAutoTarget',
                                    'Worked out by the ER calculator for this rotation, and again for each weapon a build tries. Choose Manual to type your own.'
                                  )
                        }
                      >
                        <Box
                          component="span"
                          tabIndex={0}
                          aria-label={t('teamOpt.kqm.erInput', {
                            defaultValue: '{{character}} minimum ER (%)',
                            character: characterKey,
                          })}
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                            gap: 0.5,
                            height: 36,
                            px: { xs: 1, sm: 1.25 },
                            borderRadius: tokens.radius.control,
                            fontSize: 14,
                            fontWeight: 600,
                            color: 'text.secondary',
                            bgcolor: tokens.inset,
                            cursor: 'default',
                            ...numSx,
                            ...focusSx,
                          }}
                        >
                          <Box
                            component="span"
                            sx={{
                              ...type.label,
                              mr: 'auto',
                              display: { sm: 'none' },
                            }}
                          >
                            {t('teamOpt.kqm.erShort', 'ER')}
                          </Box>
                          {erUpdating
                            ? '…'
                            : (built ?? (text || KQM_ER_DEFAULT))}
                          <Box component="span" sx={type.label}>
                            %
                          </Box>
                        </Box>
                      </Tooltip>
                    ) : (
                      <Tooltip
                        arrow
                        title={
                          invalid
                            ? t('teamOpt.kqm.erInvalid', 'Enter 100 or more')
                            : ''
                        }
                      >
                        <TextField
                          size="small"
                          fullWidth
                          value={text}
                          error={invalid}
                          placeholder={`${KQM_ER_DEFAULT}`}
                          onChange={(e) => setEr(characterKey, e.target.value)}
                          inputProps={{
                            inputMode: 'decimal',
                            'aria-label': t('teamOpt.kqm.erInput', {
                              defaultValue: '{{character}} minimum ER (%)',
                              character: characterKey,
                            }),
                          }}
                          InputProps={{
                            startAdornment: (
                              <InputAdornment
                                position="start"
                                sx={{ display: { sm: 'none' } }}
                              >
                                <Box component="span" sx={type.label}>
                                  {t('teamOpt.kqm.erShort', 'ER')}
                                </Box>
                              </InputAdornment>
                            ),
                            endAdornment: (
                              <InputAdornment position="end">%</InputAdornment>
                            ),
                          }}
                          sx={(theme) => ({
                            ...compactFieldSx,
                            '& .MuiInputBase-root': {
                              fontSize: 14,
                              px: { xs: 1, sm: 1.25 },
                            },
                            '& .MuiInputAdornment-positionStart': {
                              mr: { xs: 0.5, sm: 1 },
                            },
                            '& .MuiInputBase-input': {
                              py: 0.875,
                              textAlign: 'right',
                              ...numSx,
                            },
                            ...(missing && {
                              '& .MuiOutlinedInput-notchedOutline': {
                                borderColor: alpha(
                                  theme.palette.warning.main,
                                  0.55
                                ),
                              },
                            }),
                          })}
                        />
                      </Tooltip>
                    )}
                  </Box>
                </Box>
              )
            })}
          </Box>
        </Box>
        <EnemyScopeContext.Provider value="kqm">
          <EnemySetup teamId={teamId} fight={fight} disabled={disabled} />
        </EnemyScopeContext.Provider>
      </Box>
      {/* what the builds may use: the weapon groups, and the drawers that choose one by one */}
      <KqmPool
        members={members}
        teamOpt={teamOpt}
        setTeamOpt={setTeamOpt}
        onWeapons={() => setTab(1)}
        onSets={() => setTab(2)}
      />
      <Drawer
        anchor="right"
        open={active && !disabled && tab !== 0}
        onClose={closePanel}
        PaperProps={{
          role: 'dialog',
          'aria-modal': true,
          'aria-label': panelTitle,
          sx: {
            width: { xs: '100%', md: 880 },
            maxWidth: '100%',
            bgcolor: tokens.panel,
            backgroundImage: 'none',
            borderLeft: hairline,
          },
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            pl: { xs: 2, sm: 2.5 },
            pr: 1.25,
            minHeight: 60,
            borderBottom: hairline,
            flexShrink: 0,
          }}
        >
          <Typography
            component="h2"
            sx={{
              ...type.section,
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              flex: 1,
              minWidth: 0,
            }}
          >
            {panelTitle}
            <InfoTooltipInline title={panelInfo} />
          </Typography>
          <IconButton
            onClick={closePanel}
            aria-label={t('teamOpt.editor.close', 'Close')}
            sx={{ ...quickSx, ...focusSx }}
          >
            <CloseIcon />
          </IconButton>
        </Box>
        <Box sx={{ p: { xs: 1.5, sm: 2.5 }, overflowY: 'auto', flex: 1 }}>
          {panelTab === 1 && (
            <KqmWeaponChooser
              embedded
              countContainer={countContainer}
              teamId={teamId}
              members={members}
              teamData={teamData}
              teamOpt={teamOpt}
              setTeamOpt={setTeamOpt}
              onOpenCalculator={() => setTab(3)}
              handSetChange={automatic ? handSetChange : undefined}
              onClose={closePanel}
            />
          )}
          {panelTab === 2 && (
            <KqmSetChooser
              embedded
              countContainer={countContainer}
              teamId={teamId}
              members={members}
              teamData={teamData}
              teamOpt={teamOpt}
              setTeamOpt={setTeamOpt}
              onClose={closePanel}
            />
          )}
          {panelTab === 3 && (
            <KqmEnergyCalculator
              members={members}
              kqm={kqm}
              fromRotation={!!rotationEnergy}
              readOnly={automatic}
              mode={{
                automatic,
                onChange: (on) => (on ? toAuto() : toManual()),
              }}
              setFight={automatic ? setFight : undefined}
              onUseRotationInputs={
                automatic
                  ? () =>
                      setTeamOpt(
                        handSetChange((previous) =>
                          withRotationInputs(previous, memberKeys)
                        )
                      )
                  : undefined
              }
              settings={shownCalculator}
              estimate={calculatorEstimate}
              setSettings={(update) => {
                setCalculatorDraft((previous) =>
                  update(teamCalculator(members, teamOpt, previous))
                )
                setCalculatorDirty(true)
              }}
            />
          )}
        </Box>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            px: { xs: 2, sm: 2.5 },
            py: 1.5,
            borderTop: hairline,
            flexShrink: 0,
          }}
        >
          {panelTab === 3 ? (
            <>
              <Typography
                role="status"
                sx={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 12.5,
                  color: 'warning.main',
                }}
              >
                {simText(calculatorEstimate.errors[0] ?? '')}
              </Typography>
              {automatic ? (
                <Button variant="contained" sx={giCtaSx} onClick={closePanel}>
                  {t('teamOpt.kqm.done', 'Done')}
                </Button>
              ) : (
                <Button
                  variant="contained"
                  sx={giCtaSx}
                  disabled={!!calculatorEstimate.errors.length}
                  onClick={applyCalculator}
                >
                  {t('teamOpt.kqm.calc.apply', 'Apply ER targets')}
                </Button>
              )}
            </>
          ) : (
            <>
              <Typography
                component="span"
                ref={countContainer}
                sx={{ ...type.label, ...numSx, flex: 1 }}
              />
              <Button variant="contained" sx={giCtaSx} onClick={closePanel}>
                {t('teamOpt.kqm.done', 'Done')}
              </Button>
            </>
          )}
        </Box>
      </Drawer>
    </Box>
  )
}

/** The build rules under the title, in one muted line (the full rule in its tooltip) */
function KqmAssumptions({
  levels,
  talents,
  standard,
}: {
  /** Each member's */
  levels: readonly KqmLevel[]
  talents: 9 | 10
  /** The artifact standard's name (Mixed when set per member) */
  standard: string
}) {
  const { t } = useTranslation('page_team')
  const lowest = Math.min(...levels)
  const highest = Math.max(...levels)
  const labels = [
    levelText(
      !levels.length
        ? KQM_LEVEL
        : lowest === highest
          ? lowest
          : `${lowest}–${highest}`
    ),
    t('teamOpt.kqm.ruleConsDefaults', '4★ C6 · 5★ C0–C2'),
    t('teamOpt.kqm.ruleTalentsLevel', {
      defaultValue: 'Talents {{level}}/{{level}}/{{level}}',
      level: talents,
    }),
    t('teamOpt.kqm.ruleArtifactsStandard', {
      defaultValue: '+20 artifacts: {{standard}}',
      standard,
    }),
  ]
  return (
    <FieldLabel
      // (under the step's title, aligned with its text)
      sx={{ mt: 0.75, pl: '38px', lineHeight: 1.5 }}
      tip={t('teamOpt.kqm.subtitleLevels', {
        defaultValue:
          'Standard KQM builds for this rotation: level 90 (95 or 100 where set below); 4★ and the Traveler C6, standard 5★ C2, 5★ from the free constellation event C1, other 5★ C0 (each can be changed below); the talent levels set below; five +20 artifacts at the standard set below ({{standard}}).',
        standard,
      })}
    >
      {labels.join('  ·  ')}
    </FieldLabel>
  )
}

/**
 * What a KQM run is set up with, or was run with: each member's constellation, level and minimum ER,
 * the weapons and sets it compares, where its ER comes from. With `now`, what has changed since
 * is shown as it is now (→).
 */
/**
 * Whether the weapons a run compares were changed from KQM mode's own: the list (ticked or left
 * out) or a refinement
 */
function kqmWeaponsCustom(kqm: TeamOptKqm) {
  const excluded = kqmExcludedWeapons(kqm)
  const standard = new Set(kqmDefaultExcludedWeapons())
  const list =
    excluded.size !== standard.size ||
    [...excluded].some((key) => !standard.has(key))
  const refinements =
    (kqm.refinement5 ?? 1) !== 1 ||
    (kqm.refinement4 ?? 5) !== 5 ||
    (kqm.refinementStandard5 ?? 1) !== 1 ||
    (kqm.refinementBp ?? 1) !== 1 ||
    (kqm.refinementStandard4 ?? 5) !== 5 ||
    Object.keys(kqm.refinements ?? {}).length > 0
  const memberRestrictions =
    Object.keys(kqm.excludedWeaponMembers ?? {}).length > 0
  return list || refinements || memberRestrictions
}
/** Whether any artifact set was left out of a run's choice */
const kqmSetsCustom = (kqm: TeamOptKqm) => !!kqm.excludedSets?.length

export function KqmSetupSummary({
  members,
  settings,
  now,
  rotation,
  enemy,
  enemyNow,
  fight,
  er: runEr,
  sx,
}: {
  members: TeamOptMember[]
  settings: TeamOpt
  /** The run's ER: with Automatic ER, what its builds need (the setup's is an estimate) */
  er?: KqmResult['energyRecharge']
  /** The builds in the fight (a Stygian boss: how long they take to defeat it) */
  fight?: FightTeam
  /** The setup as it is now */
  now?: TeamOpt
  /** The enemy the run was for (absent: run before this was kept; a custom one's HP: now's) */
  enemy?: FightEnemy
  /** The team's enemy now, when it is not the same */
  enemyNow?: RunEnemy
  /** Its rotation's attacks: the written rotation as KQM played it, or the attacks entered */
  rotation?: 'played' | 'entered'
  sx?: SxProps<Theme>
}) {
  const { t, i18n } = useTranslation([
    'page_team',
    'weaponNames_gen',
    'artifactNames_gen',
  ])
  const isRightToLeft = useIsRightToLeft()
  const { gender } = useDBMeta()
  const num = (value: number) => localizeDecimal(`${value}`, i18n?.language)
  const kqm = settings.kqm ?? defaultTeamOptKqm
  const nowKqm = now ? (now.kqm ?? defaultTeamOptKqm) : undefined
  const fromCalculator = kqm.energySource === 'calculator'
  const keys = members.map((m) => m.characterKey)
  // (members at different standards, in the run or now: each member's pill shows its own)
  const standardsMixed =
    kqmStandardsMixed(kqm, keys) ||
    (!!nowKqm && kqmStandardsMixed(nowKqm, keys))
  const standard = kqmStandardText(t, kqm, keys)
  const nowStandard = nowKqm && kqmStandardText(t, nowKqm, keys)
  /** What it is now, if that changed */
  const nowIs = (value: ReactNode) => (
    <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>
      <Box
        component="span"
        aria-hidden
        sx={{ color: 'text.secondary', fontWeight: 400 }}
      >
        {isRightToLeft ? ' ← ' : ' → '}
      </Box>
      {value}
    </Box>
  )
  const item = { display: 'inline-flex', alignItems: 'center', gap: 0.75 }
  /**
   * The weapons or sets: as KQM mode picks them, or changed by hand (juanlab: `customChoice`, as
   * `custom` is also the group of the Custom artifacts' texts in Italian)
   */
  const choiceLabel = (custom: boolean) =>
    custom
      ? t('teamOpt.kqm.customTier', 'Custom')
      : t('teamOpt.kqm.default', 'Default')
  /** The ER targets: from the ER calculator, or typed in */
  const erLabel = (calculated: boolean) =>
    calculated
      ? t('teamOpt.kqm.erAuto', 'Auto-calculated')
      : t('teamOpt.kqm.customTier', 'Custom')
  return (
    <Box
      sx={[
        {
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 2.5,
          rowGap: 1.25,
          ...numSx,
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {/* the members: each a pill, its constellation and the ER it was built to */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
        {members.map(({ characterKey }) => {
          const cons = kqmMemberConstellation(characterKey, kqm)
          const nowCons = nowKqm && kqmMemberConstellation(characterKey, nowKqm)
          const level = kqmMemberLevel(characterKey, kqm)
          const nowLevel = nowKqm && kqmMemberLevel(characterKey, nowKqm)
          const er = kqmEnergyRequirement(kqm, characterKey)
          const nowEr = nowKqm && kqmEnergyRequirement(nowKqm, characterKey)
          const runMinimum =
            kqm.energySource === 'calculator'
              ? runEr?.[characterKey]?.minimum
              : undefined
          const shownEr =
            runMinimum !== undefined && Number.isFinite(runMinimum)
              ? +runMinimum.toFixed(1)
              : er
          const lockedWeapons = kqmLockedWeapons(characterKey, kqm)
          const lockedSets = kqmLockedSets(characterKey, kqm)
          const memberStandard = kqmMemberStandard(characterKey, kqm)
          const nowMemberStandard =
            nowKqm && kqmMemberStandard(characterKey, nowKqm)
          return (
            <SuspenseTooltip
              key={characterKey}
              arrow
              title={
                <>
                  <CharacterName characterKey={characterKey} gender={gender} />
                  {`: ${levelText(level)}, C${cons}, ${t('teamOpt.kqm.minEr', 'Min ER')} ${num(shownEr)}%`}
                  {standardsMixed && `, ${kqmStandardName(t, memberStandard)}`}
                  {lockedWeapons &&
                    `, ${lockedWeapons.map((w) => `${t(`weaponNames_gen:${w.key}`, w.key)} R${w.refinement}`).join(' / ')} (${t('teamOpt.kqm.weaponLocked', 'Weapon locked')})`}
                  {lockedSets &&
                    `, ${lockedSets.map((k) => t(`artifactNames_gen:${k}`, k)).join(' / ')} (${t('teamOpt.kqm.setsLocked', 'Sets locked')})`}
                </>
              }
            >
              <Box
                component="span"
                sx={{
                  ...item,
                  gap: 0.75,
                  height: 32,
                  pl: 0.375,
                  pr: 1.25,
                  borderRadius: 999,
                  bgcolor: alpha(giTokens.parchment, 0.035),
                  boxShadow: `inset 0 0 0 1px ${tokens.hairline}`,
                  fontSize: 13,
                }}
              >
                <MemberAvatar characterKey={characterKey} size={24} />
                <Box
                  component="span"
                  sx={{ color: 'text.primary', fontWeight: 650 }}
                >
                  C{cons}
                </Box>
                {nowCons !== undefined &&
                  nowCons !== cons &&
                  nowIs(`C${nowCons}`)}
                {/* (said only where a member's is, or is now, another than KQM's 90) */}
                {(level !== KQM_LEVEL ||
                  (nowLevel !== undefined && nowLevel !== level)) && (
                  <Box component="span">{levelText(level)}</Box>
                )}
                {nowLevel !== undefined &&
                  nowLevel !== level &&
                  nowIs(levelText(nowLevel))}
                <Box component="span" sx={{ color: 'text.secondary' }}>
                  {num(shownEr)}% {t('teamOpt.kqm.erShort', 'ER')}
                </Box>
                {nowEr !== undefined && nowEr !== er && nowIs(`${num(nowEr)}%`)}
                {standardsMixed &&
                  nowMemberStandard !== undefined &&
                  nowMemberStandard !== memberStandard &&
                  nowIs(kqmStandardName(t, nowMemberStandard))}
                {(lockedWeapons || lockedSets) && (
                  <LockOutlinedIcon
                    aria-label={t('teamOpt.kqm.locked', 'Locked')}
                    sx={{ fontSize: 14, color: 'primary.main', ml: -0.25 }}
                  />
                )}
              </Box>
            </SuspenseTooltip>
          )
        })}
      </Box>
      {/* the run's settings: small labelled figures, hairlines between them */}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'stretch',
          rowGap: 1,
          '& > *': { px: 1.75, borderLeft: `1px solid ${tokens.hairline}` },
          '& > *:first-of-type': { pl: { xs: 0, md: 1.75 } },
          '@media (max-width: 899.95px)': {
            '& > *:first-of-type': { borderLeft: 0 },
          },
        }}
      >
        <SpecStat label={t('teamOpt.kqm.talents', 'Talents')}>
          {`${kqmTalentLevel(kqm)}/${kqmTalentLevel(kqm)}/${kqmTalentLevel(kqm)}`}
          {nowKqm &&
            kqmTalentLevel(nowKqm) !== kqmTalentLevel(kqm) &&
            nowIs(
              `${kqmTalentLevel(nowKqm)}/${kqmTalentLevel(nowKqm)}/${kqmTalentLevel(nowKqm)}`
            )}
        </SpecStat>
        <SpecStat label={t('teamOpt.kqm.artifactsLabel', 'Artifacts')}>
          {standard}
          {nowStandard && nowStandard !== standard && nowIs(nowStandard)}
        </SpecStat>
        <SpecStat label={t('teamOpt.kqm.weaponsLabel', 'Weapons')}>
          {choiceLabel(kqmWeaponsCustom(kqm))}
          {nowKqm &&
            kqmWeaponsCustom(nowKqm) !== kqmWeaponsCustom(kqm) &&
            nowIs(choiceLabel(kqmWeaponsCustom(nowKqm)))}
        </SpecStat>
        <SpecStat label={t('teamOpt.kqm.setsLabel', 'Artifact sets')}>
          {choiceLabel(kqmSetsCustom(kqm))}
          {nowKqm &&
            kqmSetsCustom(nowKqm) !== kqmSetsCustom(kqm) &&
            nowIs(choiceLabel(kqmSetsCustom(nowKqm)))}
        </SpecStat>
        <SpecStat label={t('teamOpt.kqm.erLabel', 'ER target')}>
          {erLabel(fromCalculator)}
          {nowKqm &&
            nowKqm.energySource !== kqm.energySource &&
            nowIs(erLabel(nowKqm.energySource === 'calculator'))}
        </SpecStat>
        {enemy && (
          <SpecStat label={t('teamOpt.enemy.label', 'Enemy')}>
            <EnemySummary enemy={enemy} />
            <EnemyDefeatTime enemy={enemy} team={fight} />
            {enemyNow && <EnemyChange was={enemy} now={enemyNow} />}
          </SpecStat>
        )}
        {rotation === 'played' && (
          <Tooltip
            arrow
            title={t(
              'teamOpt.kqm.rotationPlayedTip',
              'The written rotation played for these builds: at these constellations, with their weapons and artifact sets, counting the rotations chosen beside it (Steady DPS unless you chose others).'
            )}
          >
            <Box sx={{ display: 'grid', cursor: 'help' }}>
              <SpecStat label={t('teamOpt.kqm.rotationLabel', 'Rotation')}>
                {t(
                  'teamOpt.kqm.rotationPlayedValue',
                  'Played for these builds'
                )}
              </SpecStat>
            </Box>
          </Tooltip>
        )}
      </Box>
    </Box>
  )
}

/** One of the run's settings: a small label over its value */
function SpecStat({
  label,
  children,
}: {
  label: ReactNode
  children: ReactNode
}) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        alignContent: 'start',
        gap: 0.25,
        minWidth: 0,
      }}
    >
      <Typography
        component="span"
        sx={{
          fontSize: 11.5,
          fontWeight: 500,
          color: 'text.secondary',
          lineHeight: 1.2,
        }}
      >
        {label}
      </Typography>
      <Typography
        component="span"
        sx={{
          fontSize: 13.5,
          fontWeight: 650,
          lineHeight: 1.3,
          display: 'inline-flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 0.75,
          rowGap: 0.25,
          minHeight: 22,
          overflowWrap: 'anywhere',
          ...numSx,
        }}
      >
        {children}
      </Typography>
    </Box>
  )
}

/**
 * What to know about the run, as chips at the bar's right: the waits a rotation keeps hitting, the
 * rotation or the setup changed since
 */
function KqmRunNotes({
  stalls,
  rotationChanged,
  stale,
}: {
  stalls?: RotationWait[]
  rotationChanged?: boolean
  stale?: boolean
}) {
  const { t, i18n } = useTranslation('page_team')
  const oneDecimal = (n: number) =>
    n.toLocaleString(i18n?.language, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })
  const { palette } = useTheme()
  const warn = palette.warning.main
  const quiet = palette.text.secondary
  const chip = (tone: string) => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: 0.625,
    minHeight: 28,
    maxWidth: '100%',
    minWidth: 0,
    py: 0.25,
    px: 1.25,
    borderRadius: 999,
    fontSize: 12.5,
    fontWeight: 600,
    color: tone,
    bgcolor: alpha(tone, 0.1),
    boxShadow: `inset 0 0 0 1px ${alpha(tone, 0.28)}`,
    // (one line when it fits; on a phone it wraps inside the row)
    overflowWrap: 'anywhere',
  })
  return (
    <>
      {!!stalls?.length && (
        <Tooltip
          arrow
          title={
            <Box>
              {stalls.some((s) => !s.stamina) &&
                t(
                  'teamOpt.kqm.stallsTip',
                  'Played several times in a row, the rotation reaches these before they are ready again, and waits each time (its time and DPS include the wait). Write them with a ? to use them only when ready ("Sucrose N1 E? D"), or use something else there (a Charged Attack).'
                )}
              {stalls.some((s) => s.stamina) && (
                <Box sx={{ mt: stalls.some((s) => !s.stamina) ? 1 : 0 }}>
                  {staminaWaitsText(t)}
                </Box>
              )}
              {stalls.map(({ label, seconds, stamina }) => (
                <Box key={label} sx={{ mt: 0.5, ...numSx }}>
                  {stallLabel(label)}
                  {stamina && ` (${t('teamOpt.frames.stamina', 'Stamina')})`}:{' '}
                  {oneDecimal(seconds)} s
                </Box>
              ))}
            </Box>
          }
        >
          <Box
            component="span"
            sx={{ ...chip(warn), cursor: 'help', ...numSx }}
          >
            <WarningAmberRoundedIcon sx={{ fontSize: 15 }} />
            {t('teamOpt.kqm.stalls', {
              defaultValue: 'Waits {{seconds}} s per rotation',
              seconds: oneDecimal(stalls.reduce((n, s) => n + s.seconds, 0)),
            })}
          </Box>
        </Tooltip>
      )}
      {rotationChanged && (
        <Box component="span" sx={chip(quiet)}>
          <HistoryRoundedIcon sx={{ fontSize: 15 }} />
          {t('teamOpt.kqm.rotationChanged', 'Rotation changed')}
        </Box>
      )}
      {stale && (
        <Box component="span" role="status" sx={chip(quiet)}>
          <HistoryRoundedIcon sx={{ fontSize: 15 }} />
          {t('teamOpt.kqm.staleShort', 'Setup changed. Run again to refresh.')}
        </Box>
      )}
    </>
  )
}
/** A wait's label: `<member> <action>` (the member's name, then the action) or `swap <member>` */
function StallLabel({ label }: { label: string }) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const [first, ...rest] = label.split(' ')
  const swap = first === 'swap'
  const characterKey = (swap ? rest[0] : first) as CharacterKey
  return (
    <>
      {swap && `${t('teamOpt.kqm.stallSwap', 'swap to')} `}
      <CharacterName characterKey={characterKey} gender={gender} />
      {!swap && ` ${rest.join(' ')}`}
    </>
  )
}
const stallLabel = (label: string) => <StallLabel label={label} />

/** A member's KQM constellation: the standard one (marked) or any other, C0–C6 */
function KqmConstellationSelect({
  value,
  standard,
  disabled,
  characterKey,
  onChange,
}: {
  value: number
  standard: number
  disabled?: boolean
  characterKey: CharacterKey
  onChange: (value: number) => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <Select
      size="small"
      fullWidth
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      inputProps={{
        'aria-label': t('teamOpt.kqm.consLabel', {
          defaultValue: '{{character}} constellation',
          character: characterKey,
        }),
      }}
      renderValue={(v) => (
        <Box
          component="span"
          key={v}
          sx={{
            display: 'inline-block',
            '@keyframes kqmConsPop': {
              from: { transform: 'scale(.7)', opacity: 0.4 },
              to: { transform: 'none', opacity: 1 },
            },
            animation: `kqmConsPop .26s ${ease.spring} backwards`,
            [reducedMotion]: { animation: 'none' },
          }}
        >
          C{v}
        </Box>
      )}
      MenuProps={{ PaperProps: { sx: { minWidth: 180 } } }}
      sx={(theme) => ({
        ...compactFieldSx,
        // (another constellation than the standard one: an edited value)
        ...(value !== standard && {
          color: 'primary.main',
          '& .MuiOutlinedInput-notchedOutline': {
            borderColor: alpha(theme.palette.primary.main, 0.6),
          },
        }),
      })}
    >
      {[0, 1, 2, 3, 4, 5, 6].map((c) => (
        <MenuItem key={c} value={c} sx={numSx}>
          C{c}
          {c === standard && (
            <Box component="span" sx={{ ...type.label, ml: 'auto', pl: 2 }}>
              {t('teamOpt.kqm.consStandard', 'KQM standard')}
            </Box>
          )}
        </MenuItem>
      ))}
    </Select>
  )
}

/** A member's level in its KQM build, under its name: 90 (the standard one, quiet), 95 or 100 */
function KqmLevelSelect({
  value,
  characterKey,
  onChange,
}: {
  value: KqmLevel
  characterKey: CharacterKey
  onChange: (value: KqmLevel) => void
}) {
  const { t } = useTranslation('page_team')
  return (
    <Select
      variant="standard"
      disableUnderline
      // (its row is dragged by a press)
      onPointerDown={(e) => e.stopPropagation()}
      value={value}
      onChange={(e) => onChange(Number(e.target.value) as KqmLevel)}
      inputProps={{
        'aria-label': t('teamOpt.kqm.levelLabel', {
          defaultValue: '{{character}} level',
          character: characterKey,
        }),
      }}
      renderValue={(v) => levelText(v)}
      MenuProps={{ PaperProps: { sx: { minWidth: 180 } } }}
      sx={{
        fontSize: 12,
        lineHeight: 1.4,
        color: value === KQM_LEVEL ? 'text.secondary' : 'primary.main',
        ...(value !== KQM_LEVEL && { fontWeight: 600 }),
        // (nothing here moves the member)
        cursor: 'pointer',
        // (taller than its text to tap, the row no taller for it)
        my: -0.5,
        '& .MuiSelect-select': {
          ...numSx,
          p: 0,
          py: 0.75,
          minHeight: 0,
          borderRadius: tokens.radius.control,
          '&&': { pr: 2.25 },
          '&:focus': { bgcolor: 'transparent' },
        },
        '& .MuiSelect-icon': { fontSize: 18, right: -1, color: 'inherit' },
        '&:hover': { color: value === KQM_LEVEL ? 'text.primary' : undefined },
      }}
    >
      {kqmLevels.map((level) => (
        <MenuItem key={level} value={level} sx={numSx}>
          {levelText(level)}
          {level === KQM_LEVEL && (
            <Box component="span" sx={{ ...type.label, ml: 'auto', pl: 2 }}>
              {t('teamOpt.kqm.consStandard', 'KQM standard')}
            </Box>
          )}
        </MenuItem>
      ))}
    </Select>
  )
}

/** A compact team overview; the selected member is explored in a single inspector. */
/** A member's Energy Recharge as a tag: amber below its requirement (the requirement on hover) */
function ErTag({ er }: { er: { value: number; minimum: number } }) {
  const { t } = useTranslation('page_team')
  const short = er.value + 1e-6 < er.minimum
  const label = t('teamOpt.kqm.erResult', {
    defaultValue: 'ER {{value}}% / {{minimum}}% required',
    value: +er.value.toFixed(1),
    minimum: +er.minimum.toFixed(1),
  })
  return (
    <Tooltip arrow title={label}>
      <Box
        component="span"
        aria-label={label}
        sx={(theme) => erPillSx(theme, short ? 'short' : 'met')}
      >
        <StatIcon statKey="enerRech_" />
        {/* juanlab: its own key (erShort is the plain "ER" elsewhere, and its translation has no value) */}
        {t('teamOpt.kqm.erPill', {
          defaultValue: 'ER {{value}}%',
          value: er.value.toFixed(0),
        })}
      </Box>
    </Tooltip>
  )
}

function ConstellationPill({ value }: { value: number }) {
  return <ConsBadge value={value} />
}

/**
 * How many background threads build a run's formulas on this device: automatic (by its memory and
 * cores), or chosen. Kept per device, not with the team.
 */
function KqmThreads() {
  const { t } = useTranslation('page_team')
  const [threads, setThreads] = useState(kqmBuildThreads)
  const auto = kqmBuildThreadsAuto()
  const most = kqmBuildThreadsMax()
  const label = t('teamOpt.kqm.threads', 'Threads')
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
      <FieldLabel
        tip={t(
          'teamOpt.kqm.threadsTip',
          'Background threads that build the team’s formulas. Auto uses up to two during team searches to leave memory for search and replay workers. More threads use more memory and may help on some teams.'
        )}
      >
        {label}
      </FieldLabel>
      <Select
        size="small"
        value={threads === undefined ? 'auto' : String(Math.min(threads, most))}
        inputProps={{ 'aria-label': label }}
        onChange={(e) => {
          const next =
            e.target.value === 'auto' ? undefined : Number(e.target.value)
          setKqmBuildThreads(next)
          setThreads(next)
        }}
        sx={{ minWidth: 92, '& .MuiSelect-select': { py: 0.5 } }}
      >
        <MenuItem value="auto">
          {t('teamOpt.kqm.threadsAuto', {
            defaultValue: 'Auto ({{n}})',
            n: auto,
          })}
        </MenuItem>
        {Array.from({ length: most }, (_, i) => i + 1).map((n) => (
          <MenuItem key={n} value={String(n)}>
            {n}
          </MenuItem>
        ))}
      </Select>
    </Box>
  )
}

/**
 * Above preliminary results: they are the run's best so far, not final (with its progress), and
 * once its result replaces them, a moment, that they are final. Its own component: the progress
 * redraws it, not the results.
 */
function KqmPreliminary({
  teamId,
  final,
  progress: givenProgress,
  quiet = false,
  label,
  finalLabel,
}: {
  teamId: string
  final: boolean
  /** Another run's progress (0 to 1); absent: the team's KQM run's */
  progress?: number
  /**
   * Its host says the progress (KQM Compare's status line): no live region, and no "still
   * improving" (its builds are not what changes)
   */
  quiet?: boolean
  /** In place of "Preliminary builds" (with `quiet`: what is still worked out) */
  label?: string
  /** In place of "Final builds" (with `quiet`: what is now done) */
  finalLabel?: string
}) {
  const { t } = useTranslation('page_team')
  const own = useKqmProgress(teamId).progress
  const progress = givenProgress ?? own
  const tone = final ? 'success.main' : tokens.gold
  return (
    <Box
      {...(!quiet && { role: 'status', 'aria-live': 'polite' as const })}
      sx={{
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        mb: 2,
        px: 1.5,
        py: 1,
        borderRadius: tokens.radius.inset,
        border: '1px solid',
        borderColor: final
          ? (theme) => alpha(theme.palette.success.main, 0.4)
          : alpha(tokens.gold, 0.45),
        bgcolor: final
          ? (theme) => alpha(theme.palette.success.main, 0.08)
          : alpha(tokens.gold, 0.08),
        transition: 'border-color .5s, background-color .5s',
        // the builds settling: a light sweeps across once
        ...(final && {
          '&::after': {
            content: '""',
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: (theme) =>
              `linear-gradient(100deg, transparent 30%, ${alpha(theme.palette.success.main, 0.28)} 50%, transparent 70%)`,
            backgroundSize: '260% 100%',
            animation: 'kqmSettled .9s cubic-bezier(.3,.6,.3,1) both',
          },
          '@keyframes kqmSettled': {
            from: { backgroundPosition: '130% 0', opacity: 1 },
            to: { backgroundPosition: '-30% 0', opacity: 0 },
          },
          [reducedMotion]: { '&::after': { display: 'none' } },
        }),
      }}
    >
      {final ? (
        <DrawnCheck size={18} />
      ) : (
        // (turning only: its shrinking arc would draw the page on every frame of a run)
        <CircularProgress
          disableShrink
          size={14}
          thickness={5}
          sx={{ color: tone }}
        />
      )}
      <Typography sx={{ ...type.body, fontWeight: 600, color: tone }}>
        {final
          ? (finalLabel ?? t('teamOpt.kqm.finalBuilds', 'Final builds'))
          : (label ?? t('teamOpt.kqm.preliminary', 'Preliminary builds'))}
      </Typography>
      {!final && (
        <>
          {!quiet && (
            <>
              <Typography sx={type.label}>
                {t('teamOpt.kqm.stillImproving', 'still improving')}
              </Typography>
              <InfoTooltipInline
                title={t(
                  'teamOpt.kqm.preliminaryTip',
                  'The best builds found so far. The run is still trying better weapons, sets and teammates’ builds: the figures, builds and rankings here can still change, and update when it finds better ones.'
                )}
              />
            </>
          )}
          <Typography sx={{ ...type.label, ...numSx, ml: 'auto' }}>
            <AnimatedNumber
              value={Math.round(progress * 100)}
              duration={450}
              reserve="end"
              format={(v) => `${Math.round(v)}%`}
            />
          </Typography>
          <ProgressBeam value={progress} color={tokens.gold} />
        </>
      )}
    </Box>
  )
}

/** The picked team's damage against the run's best (nothing while they are the same) */
function VsBest({
  live,
  value,
  best,
  rotationTime,
}: {
  live: Live<number | undefined>
  value: number
  best: number
  rotationTime?: number
}) {
  const { t, i18n } = useTranslation('page_team')
  const change = (useLive(live) ?? value) / best - 1
  if (Math.abs(change) < 0.0005) return null
  return (
    <Tooltip
      arrow
      title={t('teamOpt.kqm.vsBestTip', {
        defaultValue: 'The run’s best builds: {{total}}',
        total: formatRateFull(best, rotationTime, i18n?.language),
      })}
    >
      <Typography
        sx={{
          ...type.label,
          ...numSx,
          cursor: 'help',
          color: change > 0 ? 'success.main' : 'text.secondary',
        }}
      >
        {t('teamOpt.kqm.vsBest', {
          defaultValue: '{{diff}} vs best',
          diff: `${change > 0 ? '+' : '−'}${Math.abs(change * 100).toFixed(1)}%`,
        })}
      </Typography>
    </Tooltip>
  )
}

/** Its children on another database: what they read and compute with `useDatabase` is on it */
function OnDatabase({
  database,
  children,
}: {
  database: ArtCharDatabase
  children: ReactNode
}) {
  const context = useContext(DatabaseContext)
  const value = useMemo(() => ({ ...context, database }), [context, database])
  return (
    <DatabaseContext.Provider value={value}>
      {children}
    </DatabaseContext.Provider>
  )
}

/**
 * The KQM run's results. With `database` (KQM Compare's team B, on a throwaway copy) everything
 * below reads that database (`useDatabase`, `useTeam`), not the page's.
 */
export function KqmResults(props: Parameters<typeof KqmResultsView>[0]) {
  // (its parts' titles, Top builds and Damage share, a level below its own)
  const view = (
    <SubsectionLevel.Provider
      value={((props.headingLevel ?? 2) + 1) as 3 | 4 | 5 | 6}
    >
      <KqmResultsView {...props} />
    </SubsectionLevel.Provider>
  )
  return props.database ? (
    <OnDatabase database={props.database}>{view}</OnDatabase>
  ) : (
    view
  )
}

function KqmResultsView({
  teamId,
  runSettings,
  members,
  result,
  seconds,
  rotationTime,
  stale,
  now,
  setup,
  rotation,
  stalls,
  running,
  improving,
  fresh,
  onDiscard,
  actions,
  onCompareInvestments,
  onShareInvestments,
  onView,
  database: ownDatabase,
  readOnly = !!ownDatabase,
  replayRotation,
  progress,
  heldLabel,
  inspectorNote,
  preliminary = 'default',
  preliminaryLabel,
  preliminaryFinalLabel,
  unfinished = false,
  headingLevel = 2,
  teamData,
  timeline,
  enemy,
  enemyNow,
  applications,
}: {
  teamId: string
  runSettings: TeamOpt
  /** The written rotation's element applications per second (a Stygian boss's mechanics) */
  applications?: FightApplications
  /** The enemy it was found for (absent: found before this was kept) */
  enemy?: RunEnemy
  /** The team's enemy now, when it is not the same */
  enemyNow?: RunEnemy
  /** Under the results: the written rotation's timeline as these builds play it */
  timeline?: ReactNode
  /** The members' data: only which element each attack deals (the damage share by element) */
  teamData?: TeamData
  /** The setup as it is now (what changed since the run is shown) */
  now?: TeamOpt
  /** The setup as it was set for the run (`runSettings` has the rotation it played) */
  setup?: TeamOpt
  /** The rotation's attacks: the written rotation as KQM played it, or the attacks entered */
  rotation?: 'played' | 'entered'
  /** What each rotation waited for to be ready, played as KQM plays it */
  stalls?: RotationWait[]
  members: TeamOptMember[]
  result: KqmResult
  seconds: number
  rotationTime?: number
  stale?: boolean
  running?: boolean
  /** The run's builds so far: it is still looking for better ones (its members can be viewed) */
  improving?: boolean
  /** Just found: its figures count up and a light sweeps it as it appears */
  fresh?: boolean
  /** Absent (or read only): no discard */
  onDiscard?: () => void
  /** More actions beside Share (the team's versions) */
  actions?: ReactNode
  /** Scroll to / focus the interactive Investment comparison panel */
  onCompareInvestments?: () => void
  onShareInvestments?: () => void
  /** The team with other equipment picked here (undefined: the run's own), once a pick has settled */
  onView?: (view: KqmResult | undefined) => void
  /**
   * The database the result was computed on, when it is not the page's (KQM Compare's team B,
   * on a throwaway copy): every comparison and read below is on it
   */
  database?: ArtCharDatabase
  /**
   * A result that is not the team's (KQM Compare's team B): nothing to discard, share as the
   * team's, or keep; its picks are compared all the same (by default, with `database`)
   */
  readOnly?: boolean
  /**
   * The rotation its picks are played with, when it is not the team's written one (KQM Compare's
   * team B: its own); kept the same while shown
   */
  replayRotation?: KqmRotation
  /** Its run's progress (0 to 1) while its builds are preliminary; absent: the team's KQM run's */
  progress?: number
  /** Said on the tiles of members whose build is held (not optimized), with a lock */
  heldLabel?: string
  /** A line by the inspector, its explanation in ⓘ */
  inspectorNote?: { label: string; tip: string }
  /**
   * The banner over builds still improving: `'quiet'` when the host says the progress itself
   * (KQM Compare's team B): no live region, no "still improving"
   */
  preliminary?: 'default' | 'quiet'
  /** The banner's words in place of "Preliminary builds" (what is still worked out) */
  preliminaryLabel?: string
  /** The banner's words in place of "Final builds" when it ends (what is now done) */
  preliminaryFinalLabel?: string
  /** The run stopped before it finished (cancelled, failed): no "Final builds" when it ends */
  unfinished?: boolean
  /** The level of its title ("Team builds"), the inspector's a level below (default: 2) */
  headingLevel?: 2 | 3 | 4 | 5
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const uid = useId()
  // (KQM Compare's team B: the database the result was computed on, given by KqmResults)
  const database = useDatabase()
  const team = useTeam(teamId)
  const kqmTeam = useMemo(() => team && kqmEnemyTeam(team), [team])
  const [shown, setShown] = useState<CharacterKey | undefined>(
    result.optimized[0]
  )
  // (as it first shows: later builds of the same run roll from the figures shown)
  const [reveal] = useState(!!fresh)
  // Fight settings follow the live enemy while it takes the same damage.
  const fightEnemy = useMemo(
    () => (enemy && kqmTeam && sameRunEnemy(enemy, kqmTeam) ? kqmTeam : enemy),
    [enemy, kqmTeam]
  )
  const opening = startsWithoutEnergy(fightEnemy)
    ? applications?.opening
    : undefined
  // the builds in the Moongecko's Radiant Cocoon and Disentangled, when the run's enemy is it
  const cocoonSettings = useMemo(
    () =>
      enemy && (appliedStygianPreset(enemy) || opening)
        ? (() => {
            const overrides = kqmTeamOverrides(
              database,
              teamId,
              runSettings,
              result
            )
            return {
              ...overrides,
              arts: overrides.arts ?? {},
              attacks: runSettings.attacks,
            }
          })()
        : undefined,
    [enemy, opening, database, teamId, runSettings, result]
  )
  const moongecko =
    !!enemy && appliedStygianPreset(enemy)?.boss.id === MOONGECKO_BOSS
  const cocoon = useCocoonEvaluations(teamId, cocoonSettings, {
    cocoon: moongecko,
    opening: opening?.attacks,
    steady: opening && applications?.steady?.attacks,
  })
  const compared =
    shown && result.optimized.includes(shown) ? shown : result.optimized[0]
  // (the member tiles' icons a size smaller on a phone)
  const theme = useTheme()
  const narrow = useMediaQuery(theme.breakpoints.down('sm'))
  // other equipment picked in the inspector: the team as it plays with it (the figures above follow)
  // (back on the page: as it was left, its picks included)
  const [comparing, setComparing] = useState<KqmResult | undefined>(() =>
    readOnly ? undefined : kqmShownFor(teamId, result)
  )
  // a top team picked: its inspector compares on the run's own team (not on other picks), while
  // the figures shown stay until its team is worked out
  const [fromRun, setFromRun] = useState(false)
  // (a picked row's damage, shown until its team is worked out and on the page)
  const total = useNewLive<number | undefined>(() => undefined)
  const [caughtUp, setCaughtUp] = useState<{ at?: number }>()
  useEffect(() => {
    if (caughtUp && total.get() === caughtUp.at) total.set(undefined)
  }, [total, caughtUp])
  // (what is costly to draw follows once the picks have settled: how the damage splits, the best
  // teams, the timeline and the rotation on the page; back on the page: as they were left)
  const [settled, setSettled] = useState<KqmResult | undefined>(comparing)
  const { settle, cancel } = useWhenCalm((next: KqmResult | undefined) => {
    setSettled(next)
    onView?.(next)
  })
  const showView = useCallback(
    (next: KqmResult | undefined, done: boolean) => {
      const at = total.get()
      startTransition(() => {
        setFromRun(false)
        setComparing(next)
        if (done) setCaughtUp({ at })
      })
      if (done) settle(next)
    },
    [settle, total]
  )
  // (a new run starts from its own builds)
  const shownResult = useRef(result)
  useEffect(() => {
    if (shownResult.current === result) return
    shownResult.current = result
    cancel()
    total.set(undefined)
    setComparing(undefined)
    setSettled(undefined)
  }, [result, cancel, total])
  const view = comparing ?? result
  const settledView = settled ?? result
  // the team's own results (not KQM Compare's B): the team as shown, with its picks, is KQM
  // Compare's A
  useEffect(() => {
    if (!readOnly) setKqmShownView(teamId, result, comparing)
  }, [readOnly, teamId, result, comparing])
  const dataEnemy = team?.enemyOverride
  const fight = useMemo(
    () =>
      // (the Moongecko's fight needs its cocoon evaluations: no estimate without them)
      enemy && (!moongecko || cocoon)
        ? fightTeamOf({
            members: members.map((m) => m.characterKey),
            evaluation: result.after,
            attacks: runSettings.attacks,
            teamData,
            rotationTime,
            enemyOverride: enemy.enemyOverride,
            dataEnemy,
            applications,
            cocoon,
          })
        : undefined,
    [
      enemy,
      moongecko,
      members,
      result.after,
      runSettings.attacks,
      teamData,
      rotationTime,
      dataEnemy,
      applications,
      cocoon,
    ]
  )
  // a top team picked: its member's equipment, as picked in the inspector (the others the run's)
  const [picked, setPicked] = useState(0)
  const pickTeam = useCallback(
    (option: KqmTeamOption) => {
      kqmPicksOf(result).set(
        option.changed
          ? { [option.changed]: option.builds[option.changed]! }
          : {}
      )
      total.set(option.total)
      startTransition(() => {
        setFromRun(true)
        if (option.changed) setShown(option.changed)
        // (the inspector reads the picks when it opens: open it again)
        setPicked((n) => n + 1)
      })
    },
    [result, total]
  )
  const memberKeys = useMemo(
    () => members.map((m) => m.characterKey),
    [members]
  )
  const accents = useMemo(
    () => memberAccents(members.map((m) => m.characterKey)),
    [members]
  )
  // (largest damage first: the first gets the large tile)
  const ordered = useMemo(
    () =>
      [...members].sort(
        (a, b) =>
          (view.after.members[b.characterKey] ?? 0) -
          (view.after.members[a.characterKey] ?? 0)
      ),
    [members, view.after.members]
  )
  // a member's stats window, as Team optimize's (its build's pieces and final stats with the
  // builds shown), worked out once it opens
  const [statsOf, setStatsOf] = useState<CharacterKey>()
  // (deferred: the window opens at once, the builds' overrides are made in the render after)
  const statsOpen = useDeferredValue(statsOf !== undefined)
  const statsOverrides = useMemo(
    () =>
      statsOpen
        ? kqmTeamOverrides(database, teamId, runSettings, view)
        : undefined,
    [statsOpen, database, teamId, runSettings, view]
  )
  const statsDetails = useOverrideDetails(
    teamId,
    statsOverrides,
    view.played?.attacks ?? runSettings.attacks,
    statsOpen
  )
  const unit = rotationTime
    ? t('teamOpt.kqm.dpsUnit', 'DPS')
    : t('teamOpt.kqm.dmgUnit', 'DMG')
  // the layout (the player's choice, the same as Team optimize's): compact and the sheet put the
  // figure on one line across the row
  const [resultView] = useResultView()
  const compact = resultView === 'compact'
  const sheet = resultView === 'sheet'
  const wide = compact || sheet
  // the run's result replacing its preliminary builds: said for a moment, then the note folds away.
  // (decided while rendering: decided in an effect, the note left for a frame and the results
  // jumped up and back)
  const [banner, setBanner] = useState<'improving' | 'final'>()
  const [preliminaryResult, setPreliminaryResult] = useState<KqmResult>()
  if (improving && preliminaryResult !== result) {
    setPreliminaryResult(result)
    setBanner('improving')
  } else if (!improving && preliminaryResult) {
    setPreliminaryResult(undefined)
    // (cancelled, a run may leave its preliminary builds; juanlab: a run stopped before the end,
    // cancelled or failed: its builds are not said final; a quiet host's run says so by
    // `unfinished`, its result may stay the same object)
    setBanner(
      unfinished || (preliminary !== 'quiet' && preliminaryResult === result)
        ? undefined
        : 'final'
    )
  }
  const lastBanner = useRef(banner)
  if (banner) lastBanner.current = banner
  useEffect(() => {
    if (banner !== 'final') return undefined
    const id = setTimeout(() => setBanner(undefined), 4000)
    return () => clearTimeout(id)
  }, [banner])
  // (the members' tiles wait while a run has no builds to show)
  const busy = running && !improving
  return (
    <Box
      // (the team's own results: what the page scrolls to)
      id={ownDatabase ? undefined : `kqm-results-${teamId}`}
      sx={{
        p: { xs: 1, sm: 2 },
        scrollMarginTop: 88,
        containerType: 'inline-size',
      }}
    >
      {/* the team's result, and what to do with it */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          columnGap: 2,
          rowGap: 1.5,
          flexWrap: 'wrap',
          mb: 2,
        }}
      >
        <Box sx={{ flex: '1 1 240px', minWidth: 0 }}>
          {/* (the KQM tab's third step; shown elsewhere, e.g. KQM Compare's team B, a plain title at
              its level) */}
          {headingLevel === 2 ? (
            <StepTitle step={3} result>
              {t('teamOpt.kqm.teamBuilds', 'Team builds')}
            </StepTitle>
          ) : (
            <Typography component={`h${headingLevel}`} sx={type.section}>
              {t('teamOpt.kqm.teamBuilds', 'Team builds')}
            </Typography>
          )}
        </Box>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 1,
            ml: 'auto',
          }}
        >
          <ResultLayoutSwitch />
          {/* juanlab: the rest not on a read-only result (another database's) */}
          {!readOnly && actions}
          {!readOnly && onCompareInvestments && (
            <Tooltip
              arrow
              describeChild
              title={t(
                'teamOpt.invest.jumpTip',
                'Compare pull budgets across constellations, signature refinements, and conditional rotations'
              )}
            >
              <span>
                <Button
                  variant="outlined"
                  color="inherit"
                  disabled={running}
                  startIcon={<TrendingUpRoundedIcon sx={{ fontSize: 18 }} />}
                  onClick={onCompareInvestments}
                  sx={{
                    height: 40,
                    px: 1.75,
                    borderRadius: 999,
                    textTransform: 'none',
                    fontSize: 13.5,
                    fontWeight: 600,
                    borderColor: tokens.hairlineStrong,
                    color: 'text.primary',
                    bgcolor: alpha(giTokens.parchment, 0.04),
                    ...quickSx,
                    ...focusSx,
                    '&:hover': {
                      borderColor: alpha(giTokens.parchment, 0.28),
                      bgcolor: alpha(giTokens.parchment, 0.06),
                    },
                  }}
                >
                  {t('teamOpt.invest.buttonShort', 'Investments')}
                </Button>
              </span>
            </Tooltip>
          )}
          {!readOnly && (
            <KqmShareMenu
              onShareInvestments={onShareInvestments}
              teamId={teamId}
              result={result}
              shown={view}
              setup={setup ?? runSettings}
              runSettings={runSettings}
              members={members}
              characterKey={compared}
              rotationTime={rotationTime}
              disabled={running || stale}
            />
          )}
          {!readOnly && onDiscard && (
            <Tooltip arrow title={t('teamOpt.result.discard', 'Discard')}>
              <span>
                <IconButton
                  size="small"
                  disabled={running}
                  onClick={onDiscard}
                  aria-label={t('teamOpt.result.discard', 'Discard')}
                  sx={{ ...quickSx, ...focusSx }}
                >
                  <CloseIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </span>
            </Tooltip>
          )}
        </Box>
      </Box>
      {/* while the run improves on them: these are not final; then, a moment, that they are (under
          the step's title, which leads the step as the others do) */}
      {/* (juanlab: a run stopped early: gone at once, not folding away) */}
      {(!!banner || !unfinished) && (
        <Fold in={!!banner} timeout={320} unmountOnExit>
          <KqmPreliminary
            teamId={teamId}
            // (folding away: as it was last shown, so a run that stopped early is never said final)
            final={(banner ?? lastBanner.current) === 'final'}
            progress={progress}
            quiet={preliminary === 'quiet'}
            label={preliminaryLabel}
            finalLabel={preliminaryFinalLabel}
          />
        </Fold>
      )}
      {/* the result as a bento: the figure and who deals it, then one tile per member (the
          largest damage first, large): pick whose build to inspect */}
      <BentoGrid members={members.length} accents={accents}>
        <Box
          className={wide ? 'bento-hero bento-full' : 'bento-hero'}
          sx={{
            ...tileSx,
            ...tileInSx,
            ...(reveal && sheenOnceSx),
            display: 'flex',
            flexDirection: 'column',
            gap: 2.5,
            p: wide ? { xs: 2, sm: 2.5 } : { xs: 2, sm: 3 },
          }}
        >
          <Box>
            {/* the headline figure */}
            <Typography
              component="p"
              sx={{
                ...smallLabelSx,
                '&::first-letter': { textTransform: 'uppercase' },
              }}
            >
              {improving
                ? rotationTime
                  ? t('teamOpt.kqm.teamDpsSoFar', 'team DPS so far')
                  : t('teamOpt.kqm.teamDmgSoFar', 'team DMG so far')
                : rotationTime
                  ? t('teamOpt.kqm.teamDps', 'team DPS')
                  : t('teamOpt.kqm.teamDmg', 'team DMG')}
            </Typography>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'baseline',
                columnGap: 1.5,
                rowGap: 0.25,
                mt: 1,
                flexWrap: 'wrap',
              }}
            >
              <Typography
                sx={{
                  ...numSx,
                  fontSize: wide ? { xs: 30, sm: 34 } : { xs: 36, sm: 46 },
                  fontWeight: 700,
                  letterSpacing: '-0.045em',
                  lineHeight: 1,
                }}
              >
                <LiveTotal
                  live={total}
                  value={view.after.total}
                  rotationTime={rotationTime}
                  from={reveal ? 0 : undefined}
                  duration={reveal ? 900 : 420}
                  reserve="start"
                />
              </Typography>
              <VsBest
                live={total}
                value={view.after.total}
                best={result.after.total}
                rotationTime={rotationTime}
              />
            </Box>
          </Box>
          {!wide && (
            <TeamShareRows
              members={members.map((m) => m.characterKey)}
              damage={view.after.members}
              total={view.after.total}
              accents={accents}
            />
          )}
        </Box>
        {sheet && (
          <KqmSheet
            teamId={teamId}
            members={members}
            view={view}
            result={result}
            setup={setup ?? runSettings}
            enemy={enemy}
            rotationTime={rotationTime}
            selected={compared}
            onSelect={(ck) => startTransition(() => setShown(ck))}
            disabled={running && !improving}
          />
        )}
        <Box
          role="tablist"
          aria-label={t('teamOpt.kqm.teamBuilds', 'Team builds')}
          sx={{ display: sheet ? 'none' : 'contents' }}
        >
          {(compact ? members : ordered).map(({ characterKey }, i) => {
            // (with the equipment picked in the inspector, when it is not the run's)
            const build = view.builds[characterKey]
            const er = view.energyRecharge[characterKey]
            const share =
              view.after.total > 0
                ? (view.after.members[characterKey] ?? 0) / view.after.total
                : 0
            const selected = compared === characterKey
            // (a member not ranked: its build held, KQM Compare's teammates; nothing to inspect)
            const held = !!build && !result.optimized.includes(characterKey)
            const heldId = `${uid}-held-${characterKey}`
            const variant = compact ? 'compact' : i === 0 ? 'carry' : 'support'
            const carry = variant === 'carry'
            const strip = tileStrip(variant)
            const tags = (
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  columnGap: 0.625,
                  rowGap: 0.5,
                  mt: 0.625,
                }}
              >
                {kqmMemberLevel(characterKey, runSettings.kqm) !==
                  KQM_LEVEL && (
                  <LevelBadge
                    level={kqmMemberLevel(characterKey, runSettings.kqm)}
                    prefix={t('teamOpt.result.levelShort', 'Lv.')}
                  />
                )}
                <ConstellationPill
                  value={result.constellations[characterKey] ?? 0}
                />
                {er && <ErTag er={er} />}
                {/* (why it cannot be picked: said in words, not on hover only) */}
                {held && heldLabel && (
                  <Box
                    component="span"
                    id={heldId}
                    sx={{
                      ...type.label,
                      fontSize: 12,
                      lineHeight: 1.4,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.25,
                    }}
                  >
                    <LockOutlinedIcon aria-hidden sx={{ fontSize: 13 }} />
                    {heldLabel}
                  </Box>
                )}
                {!build && (
                  <Typography
                    sx={{ ...type.label, fontSize: 12, lineHeight: 1.4 }}
                  >
                    {t('teamOpt.result.kept', 'Kept')}
                  </Typography>
                )}
              </Box>
            )
            const dps = (
              <AnimatedNumber
                value={view.after.members[characterKey] ?? Number.NaN}
                from={reveal ? 0 : undefined}
                duration={reveal ? 900 : 600}
                reserve="end"
                format={(v) => formatRateShort(v, rotationTime)}
              />
            )
            // (a held member's build is not picked: KQM Compare's teammates)
            const disabled = !build || held || busy
            return (
              <Box
                key={characterKey}
                role="presentation"
                className={`bento-member bento-${variant}`}
                data-member={characterKey}
                sx={(theme) => ({
                  ...memberTileSx(theme, selected, 120 + i * 80),
                  display: 'flex',
                  flexDirection: 'column',
                  // (a held member's tile stays bright: only its pick is off)
                  ...(disabled &&
                    !(held && !busy) && { opacity: build ? 0.6 : 0.5 }),
                  // (its View stats, a pill in the corner, rises on hover or focus only, taking
                  // no room: a picture of the tiles stays clean; a touch screen shows it on the
                  // tile tapped)
                  '& .tile-stats': {
                    opacity: 0,
                    transform: 'translateY(6px)',
                    pointerEvents: 'none',
                    transition: `opacity .18s, transform .22s ${ease.silk}`,
                  },
                  '&:hover .tile-stats, &:focus-within .tile-stats': {
                    opacity: 1,
                    transform: 'none',
                    pointerEvents: 'auto',
                  },
                  ...(selected && {
                    '@media (hover: none)': {
                      '& .tile-stats': {
                        opacity: 1,
                        transform: 'none',
                        pointerEvents: 'auto',
                      },
                    },
                  }),
                  '@media (prefers-reduced-motion: reduce)': {
                    '& .tile-stats': { transition: 'none' },
                  },
                })}
              >
                <ButtonBase
                  role="tab"
                  aria-selected={selected}
                  aria-label={characterKey}
                  aria-describedby={held && heldLabel ? heldId : undefined}
                  disabled={disabled}
                  // (its inspector follows as a transition: the tap paints at once)
                  onClick={() => startTransition(() => setShown(characterKey))}
                  sx={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    justifyContent: 'flex-start',
                    textAlign: 'left',
                    p: compact ? 1.5 : 2,
                    borderRadius: 'inherit',
                    ...focusSx,
                  }}
                >
                  {variant !== 'compact' && (
                    <TileArt characterKey={characterKey} variant={variant} />
                  )}
                  <Box
                    sx={{
                      position: 'relative',
                      zIndex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: compact ? 1.25 : 1.5,
                      width: '100%',
                      textShadow: compact
                        ? 'none'
                        : '0 2px 18px rgba(0, 0, 0, .55)',
                      ...(carry && {
                        '@container (min-width: 600px)': { maxWidth: '58%' },
                      }),
                    }}
                  >
                    {carry ? (
                      <Box
                        sx={{
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'flex-end',
                          minHeight: strip - 24,
                          '@container (min-width: 600px)': {
                            minHeight: 0,
                            justifyContent: 'flex-start',
                            pt: 0.5,
                          },
                        }}
                      >
                        <Box
                          sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
                        >
                          <Box
                            component="span"
                            sx={{
                              fontSize: 11.5,
                              fontWeight: 700,
                              lineHeight: 1,
                              px: 0.875,
                              py: 0.5,
                              borderRadius: '6px',
                              color: '#0b0b0e',
                              bgcolor:
                                accents[characterKey] ?? giTokens.parchment,
                              textShadow: 'none',
                            }}
                          >
                            {t('teamOpt.result.mainDps', 'Main DPS')}
                          </Box>
                          <Box
                            component="span"
                            sx={{
                              ...smallLabelSx,
                              ...numSx,
                              color: 'text.secondary',
                            }}
                          >
                            {t('teamOpt.result.shareOfTeam', {
                              defaultValue: '{{share}} of team',
                              share: formatShare(share),
                            })}
                          </Box>
                        </Box>
                        <Typography
                          noWrap
                          sx={{
                            mt: 1.5,
                            fontSize: { xs: 26, sm: 32 },
                            fontWeight: 750,
                            letterSpacing: '-0.03em',
                            lineHeight: 1.05,
                          }}
                        >
                          <CharacterName
                            characterKey={characterKey}
                            gender={gender}
                          />
                        </Typography>
                        {tags}
                        <Box
                          sx={{
                            display: 'flex',
                            alignItems: 'baseline',
                            columnGap: 1,
                            mt: 1.75,
                            ...numSx,
                          }}
                        >
                          <Typography
                            component="span"
                            sx={{
                              ...numSx,
                              fontSize: { xs: 34, sm: 44 },
                              fontWeight: 750,
                              letterSpacing: '-0.045em',
                              lineHeight: 1,
                            }}
                          >
                            {dps}
                          </Typography>
                          <Typography
                            component="span"
                            sx={{
                              fontSize: 14,
                              fontWeight: 550,
                              color: 'text.secondary',
                            }}
                          >
                            {unit}
                          </Typography>
                        </Box>
                      </Box>
                    ) : (
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 1.5,
                          // (compact: room for a second row of badges, so the cards' gear lines up)
                          minHeight: compact ? 66 : strip - 28,
                        }}
                      >
                        <Box
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1.25,
                            minWidth: 0,
                          }}
                        >
                          {compact && (
                            <MemberAvatar
                              characterKey={characterKey}
                              size={40}
                            />
                          )}
                          <Box sx={{ minWidth: 0 }}>
                            <Typography
                              noWrap
                              sx={{
                                fontSize: compact ? 16 : 19,
                                fontWeight: 750,
                                letterSpacing: '-0.02em',
                                lineHeight: 1.15,
                              }}
                            >
                              <CharacterName
                                characterKey={characterKey}
                                gender={gender}
                              />
                            </Typography>
                            {tags}
                          </Box>
                        </Box>
                        <Box
                          sx={{ flexShrink: 0, textAlign: 'right', ...numSx }}
                        >
                          <Typography
                            component="span"
                            sx={{
                              ...numSx,
                              display: 'block',
                              fontSize: compact ? 20 : 24,
                              fontWeight: 750,
                              letterSpacing: '-0.035em',
                              lineHeight: 1.1,
                            }}
                          >
                            {dps}
                          </Typography>
                          <Typography
                            component="span"
                            sx={{
                              ...numSx,
                              display: 'block',
                              mt: 0.25,
                              fontSize: 12,
                              fontWeight: 550,
                              whiteSpace: 'nowrap',
                              color: 'text.secondary',
                            }}
                          >
                            {unit} · {formatShare(share)}
                          </Typography>
                        </Box>
                      </Box>
                    )}
                    {build && (
                      <Box sx={{ textShadow: 'none' }}>
                        <KqmGearIcons
                          characterKey={characterKey}
                          build={build}
                          size={narrow ? 32 : 40}
                        />
                      </Box>
                    )}
                    {build && (
                      <Box
                        sx={{
                          pt: 1.25,
                          borderTop: hairline,
                          textShadow: 'none',
                        }}
                      >
                        <KqmRollLine build={build} />
                      </Box>
                    )}
                  </Box>
                </ButtonBase>
                {build && (
                  <Box
                    className="tile-stats"
                    sx={{
                      position: 'absolute',
                      right: 12,
                      bottom: 12,
                      zIndex: 2,
                    }}
                  >
                    <ViewStatsButton
                      compact
                      disabled={!build || busy}
                      onClick={() => setStatsOf(characterKey)}
                    />
                  </Box>
                )}
              </Box>
            )
          })}
        </Box>
      </BentoGrid>
      <MemberStatsDialog
        characterKey={statsOf}
        members={ordered}
        onChange={setStatsOf}
        onClose={() => setStatsOf(undefined)}
        // (its header reads the team's damage only: the builds are KQM's, shown by `buildOf`)
        result={view as unknown as TeamOptResult}
        details={statsDetails}
        teamOpt={runSettings}
        rotationTime={rotationTime}
        compare={false}
        teamData={teamData}
        buffs={[]}
        onField={runSettings.onField}
        damage={false}
        characterOf={(m) => ({
          level: kqmMemberLevel(m.characterKey, runSettings.kqm),
          constellation:
            view.constellations[m.characterKey] ??
            kqmMemberConstellation(m.characterKey, runSettings.kqm),
        })}
        buildOf={(m) => {
          const build = view.builds[m.characterKey]
          return build ? (
            <KqmBuildGear
              characterKey={m.characterKey}
              build={build}
              saveAs={{
                teamId,
                teamCharId: m.teamCharId,
                ...kqmMemberLevels(m.characterKey, {
                  result: view,
                  kqm: runSettings.kqm,
                }),
              }}
            />
          ) : null
        }}
      />
      {/* what these builds were run with (what has changed since: → now), and what to know about the
          run, as chips at its right */}
      <Box
        sx={{
          ...insetSx,
          display: 'grid',
          gap: 1.25,
          px: { xs: 1.5, sm: 2 },
          py: 1.5,
          mt: 2,
          mb: 2.5,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 1,
            rowGap: 0.75,
            minHeight: 28,
          }}
        >
          <FieldLabel
            tip={t(
              'teamOpt.kqm.runWithTip',
              'The setup these builds were made with. A value after → is what it is now: run again to use it.'
            )}
          >
            {t('teamOpt.kqm.runWith', 'Run with')}
          </FieldLabel>
          <Box
            sx={{
              ml: 'auto',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'flex-end',
              gap: 0.75,
            }}
          >
            <KqmRunNotes
              stalls={stalls}
              stale={stale}
              rotationChanged={
                !!stale &&
                !!now &&
                JSON.stringify(now.attacks) !==
                  JSON.stringify((setup ?? runSettings).attacks)
              }
            />
          </Box>
        </Box>
        <KqmSetupSummary
          members={members}
          settings={setup ?? runSettings}
          er={result.energyRecharge}
          now={stale ? now : undefined}
          rotation={rotation}
          enemy={fightEnemy}
          enemyNow={enemyNow}
          fight={fight}
        />
      </Box>
      {compared && inspectorNote && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            mb: 1,
            ...type.label,
          }}
        >
          <span>{inspectorNote.label}</span>
          <InfoTooltipInline title={inspectorNote.tip} />
        </Box>
      )}
      {compared && (
        <KqmCompare
          key={`${compared}-${seconds}-${picked}`}
          teamId={teamId}
          runSettings={runSettings}
          disabled={stale || running}
          result={result}
          characterKey={compared}
          rotationTime={rotationTime}
          base={fromRun ? undefined : comparing}
          total={total}
          onView={showView}
          rotation={replayRotation}
          headingLevel={(headingLevel + 1) as 3 | 4 | 5 | 6}
        />
      )}
      {/* (supplemental, below the inspector: the best teams that change one member, and how the
          shown team's damage splits; side by side where there is room, else one under the other) */}
      <Box
        sx={{
          ...subsectionSx,
          display: 'grid',
          columnGap: 3,
          rowGap: 4,
          alignItems: 'stretch',
          gridTemplateColumns:
            'repeat(auto-fit, minmax(min(100%, 440px), 1fr))',
        }}
      >
        <KqmTopTeams
          result={result}
          rotationTime={rotationTime}
          disabled={stale || running}
          onPick={pickTeam}
        />
        <DamageShare
          members={memberKeys}
          evaluation={settledView.after}
          attacks={settledView.played?.attacks ?? runSettings.attacks}
          teamData={teamData}
          rotationTime={settledView.played?.rotationTime ?? rotationTime}
          conditionsKey={conditionsKey(teamId, 'kqm')}
        />
      </Box>
      {timeline}
      {/* the enemy's HP over the fight (a Stygian boss: its states too) */}
      {fightEnemy && (
        <LeftToRight>
          <FightTimeline enemy={fightEnemy} team={fight} />
        </LeftToRight>
      )}
    </Box>
  )
}
