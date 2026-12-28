import { InfoTooltipInline, useBottomBar } from '@genshin-optimizer/common/ui'
import type { FightEnemy, FightTeam } from '@genshin-optimizer/engine/fight'
import {
  appliedStygianPreset,
  enemyFight,
  fightBuffShare,
  MOONGECKO_BOSS,
  startsWithoutEnergy,
} from '@genshin-optimizer/engine/fight'
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import { kqmTeamOverrides } from '@genshin-optimizer/engine/optimizers/kqm'
import type { TeamOptGearComparison } from '@genshin-optimizer/engine/optimizers/team'
import {
  teamOptPool,
  teamOptResultGear,
} from '@genshin-optimizer/engine/optimizers/team'
import type { SimGear } from '@genshin-optimizer/engine/sim'
import type {
  BonusStats,
  RunAttackState,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import {
  simTeamOf,
  simTeamPrint,
  teamEnergyAuto,
  teamOptExtraBuffs,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamOpt,
  TeamOptAttack,
  TeamRotation,
} from '@genshin-optimizer/gi/db'
import {
  applyTeamRotation,
  defaultTeamOptKqm,
  initTeamOpt,
  onFieldByHand,
} from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import type { RunEnemy, TeamData } from '@genshin-optimizer/gi/ui'
import {
  CharacterName,
  partyMoveSx,
  runEnemyOf,
  sameRunEnemy,
  showUndoToast,
  teamLinkOwnGear,
  teamLinkUseImported,
  teamLinkUseOwnGear,
  useBusySignal,
  useMemberDrag,
  useMoveMembers,
} from '@genshin-optimizer/gi/ui'
import CloseIcon from '@mui/icons-material/Close'
import GroupsIcon from '@mui/icons-material/Groups'
import SyncAltRoundedIcon from '@mui/icons-material/SyncAltRounded'
import TimerOutlinedIcon from '@mui/icons-material/TimerOutlined'
import TrendingUpIcon from '@mui/icons-material/TrendingUp'
import {
  alpha,
  Box,
  Button,
  InputBase,
  Switch,
  Tooltip,
  Typography,
} from '@mui/material'
import {
  startTransition,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { BuffSwitches } from '../Buffs/BuffSwitches'
import { EnemySetup } from '../Enemy/EnemySetup'
import { kqmEnemyTeam } from '../Enemy/enemyScope'
import { kqmTheorycraftingEnabled } from '../featureFlags'
import { MemberDialog } from '../Members/MemberDialog'
import { useRoster } from '../Members/useRoster'
import { useAllowedSets } from './allowedSets'
import { changedMembers as membersToEquip } from './apply'
import { BurstScenarioButton } from './BurstScenarioButton'
import { BestTeamsButton } from './bestTeams/BestTeamsButton'
import {
  buffsForAttacker,
  useKqmSwitchBuffs,
  useKqmTeamBuffs,
  useTeamOptBuffs,
  useTeamOptResultBuffs,
} from './buffs'
import { DamageShare } from './DamageShare'
import { DirectStatsButton } from './DirectStatsButton'
import { ExtraBuffs } from './ExtraBuffs'
import { expandStore } from './expandStore'
import { useFailureText } from './failureText'
import { useCocoonEvaluations } from './fightTeam'
import {
  defaultRotationTime,
  formatDamage,
  formatGain,
  formatRateFull,
} from './format'
import { applyFoundRotation } from './foundRotation'
import { ImportStrip } from './ImportStrip'
import { KqmInterrupted, KqmResults, KqmSettings } from './KqmMode'
import { KqmProgress } from './KqmProgress'
import { KqmTimeline } from './KqmTimeline'
import { VersionsButton, VersionsDrawer } from './KqmVersionList'
import { kqmOwnSetUp } from './kqmOwn'
import { followVersionSettings, syncVersion, versionRoot } from './kqmVersions'
import { MemberAvatar } from './MemberAvatar'
import { MemberRotation } from './MemberRotation'
import { MembersPanel } from './MembersPanel'
import {
  AnimatedNumber,
  FinishLight,
  prefersReducedMotion,
  pressSx,
  reducedMotion,
  useRunFinish,
  useTransientDelta,
} from './motion'
import { PickedTeamResults, type TeamPicked } from './PickedTeamResults'
import {
  RotationInline,
  RotationsSetting,
  useTimingSetting,
} from './RotationInline'
import { RotationSearch } from './RotationSearch'
import { RotationSearchDialog } from './RotationSearchDialog'
import { RotationTransfer } from './RotationTransfer'
import {
  RotationConfigureButton,
  useRotationWriter,
  type WriterSearch,
} from './RotationWriter'
import { RunDialog } from './RunDialog'
import { RunProblem } from './RunProblem'
import { TeamRunLine } from './RunProgress'
import { useResultSession } from './resultSession'
import { conditionsKey } from './rotationConditionsStore'
import {
  teamRunRotationForRun,
  useMemberNames,
  useSimTeam,
  useTimedSetEffects,
} from './rotationReplay'
import type { RotationSearchBase } from './rotationSearchSource'
import {
  changedMembers,
  copyRotationFromKqm,
  copyRotationToKqm,
  keepRotations,
  noteHandEdit,
  rotationIdOf,
  untimedRotation,
  useAppliedRotation,
  useSameRotations,
} from './rotationStore'
import { runInputsChanged, runSettingsChanged } from './runCurrent'
import { sameBuildRoster, sameRoster, teamRoster } from './runScope'
import { TeamEnergySync } from './TeamEnergy'
import { TeamInvestment } from './TeamInvestment'
import { TeamOptInspector } from './TeamOptInspector'
import { TeamOptimizeStart, useManualStart } from './TeamOptimizeStart'
import { RestoreTeamBuildsButton, TeamEquipUndo } from './TeamOptResults'
import { TeamOptTopBuilds } from './TeamOptTopBuilds'
import { TeamSensitivity } from './TeamSensitivity'
import {
  Disclosure,
  FieldLabel,
  focusSx,
  hairline,
  insetSx,
  numSx,
  quickSx,
  Segmented,
  StepTitle,
  stepSurfaceSx,
  subsectionSx,
  tokens,
  type,
} from './ui'
import type { UsedBurstPlan } from './useBurstScenarios'
import { useCurrentEvaluation } from './useCurrentEvaluation'
import { useExtraBuffsOpen } from './useExtraBuffsOpen'
import { useKqmReveal } from './useKqmReveal'
import type { KqmRunState } from './useKqmRun'
import { kqmRunCurrent, kqmShownFor, useKqmRun } from './useKqmRun'
import type { UsedRotation } from './useRotationSearch'
import { useSettledStates, useTeamFight } from './useTeamFight'
import {
  clearKqmSwitches,
  kqmRotationSetUp,
  kqmRotationUpdate,
  kqmRotationView,
  rotationTimeReadout,
  type SetTeamOpt,
  kqmRunTeamOpt as savedKqmSettings,
  type TeamOptUpdate,
  useTeamOpt,
} from './useTeamOpt'
import { useTeamOptRefresh } from './useTeamOptRefresh'
import type { TeamOptRunState, TeamOptStatus } from './useTeamOptRun'
import { useTeamOptRun } from './useTeamOptRun'
import { VersionNote } from './VersionNote'
import { RotationSearchButton } from './WriterToolbar'

/** A section of the page: its own panel on the page's ink, as the results are */
const NO_PICKS: TeamPicked = { picks: {} }

const sectionSx = {
  bgcolor: tokens.panel,
  border: hairline,
  borderRadius: tokens.radius.panel,
  p: tokens.pad,
  minWidth: 0,
} as const

/** A result this new (ms) was just found: it is revealed (see `TeamOptResults`) */
const FRESH_MS = 4000

/** A result appears once: a short fade and rise (none with reduced motion) */
const revealSx = {
  '@keyframes teamOptReveal': {
    from: { opacity: 0, transform: 'translateY(6px)' },
    to: { opacity: 1, transform: 'none' },
  },
  animation: 'teamOptReveal .22s cubic-bezier(.2,.7,.2,1)',
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
} as const

/** One shared team rotation, with separate inventory and KQM build workflows. */
export default function TeamBuildWorkspace({
  teamId,
  teamData,
  mode,
}: {
  teamId: string
  teamData: TeamData | undefined
  mode: 'inventory' | 'kqm'
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const team = useTeam(teamId)
  // switching between Team optimize and KQM: the page fades in rather than jumping
  const investmentShare = useRef<() => void>(null)
  const workspaceRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (prefersReducedMotion()) return undefined
    const animation = workspaceRef.current?.animate?.(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' }
    )
    return () => animation?.cancel()
  }, [mode])
  // the enemy the tab is for: the team's, or the KQM tab's own
  const enemyTeam = useMemo(
    () => team && (mode === 'kqm' ? kqmEnemyTeam(team) : team),
    [team, mode]
  )
  // a result found for another enemy than the tab's now (one found before enemies were kept with
  // results: not known, not flagged)
  const enemyChanged = (enemy?: RunEnemy) =>
    !!enemy && !!enemyTeam && !sameRunEnemy(enemy, enemyTeam)
  const [storedTeamOpt, setStoredTeamOpt] = useTeamOpt(teamId)
  // A version (KQM): its shared settings are its original's when it is shown, and changed here
  // they are the original's too (so its whole family's)
  const { i18n: namesI18n } = useTranslation('charNames_gen')
  const { gender } = useDBMeta()
  const rootId = versionRoot(database, teamId)
  const versionOf = rootId !== teamId ? rootId : undefined
  useEffect(() => {
    if (mode !== 'kqm' || !versionOf) return
    const names = { i18n: namesI18n, gender }
    syncVersion(database, teamId, names)
    return followVersionSettings(database, teamId, names)
  }, [database, mode, teamId, versionOf, namesI18n, gender])
  // Each tab has its own rotation: on the KQM tab the page reads and changes KQM's (its attacks
  // and rotation time), at its constellations; the rest of the settings are shared
  const teamOpt = useMemo(
    () => (mode === 'kqm' ? kqmRotationView(storedTeamOpt) : storedTeamOpt),
    [mode, storedTeamOpt]
  )
  const setTeamOpt = useCallback<SetTeamOpt>(
    (update, byItself) =>
      setStoredTeamOpt(
        mode === 'kqm' ? kqmRotationUpdate(update) : update,
        byItself
      ),
    [mode, setStoredTeamOpt]
  )
  // `teamData` is recomputed whenever a member, a build or a conditional changes (never for Team
  // optimize's own settings, which are saved on the team too: the members stay the same object,
  // and what is worked out from them, the timeline's play, is not done again).
  // Keep the previous array reference when the member loadouts and gear didn't change (e.g. the
  // deferred `teamData` pass right after a loadout switch on Save/Equip).
  const loadouts = JSON.stringify(team?.loadoutData)
  const prevMembers = useRef<{ members: TeamOptMember[]; print: string }>()
  const members = useMemo(() => {
    const next = teamOptMembers(database, teamId)
    // (what their play reads: constellations, weapons and sets, a theorycraft build's too)
    const print = simTeamPrint(simTeamOf(next, database))
    const prev = prevMembers.current
    if (
      prev &&
      prev.print === print &&
      prev.members.length === next.length &&
      prev.members.every(
        (m, i) =>
          m.characterKey === next[i].characterKey &&
          m.teamCharId === next[i].teamCharId &&
          m.teamChar === next[i].teamChar &&
          m.loadoutDatum === next[i].loadoutDatum &&
          m.weaponId === next[i].weaponId &&
          m.isTc === next[i].isTc &&
          JSON.stringify(m.artifactIds) === JSON.stringify(next[i].artifactIds)
      )
    )
      return prev.members
    prevMembers.current = { members: next, print }
    return next
  }, [database, teamId, loadouts, teamData])
  const rosterKey = members.map((m) => m.characterKey).join(',')
  const memberKeys = useMemo(
    () => (rosterKey ? (rosterKey.split(',') as CharacterKey[]) : []),
    [rosterKey]
  )
  // who is in the team, and each member's setup, changed right here
  const lineup = useRoster(teamId)
  const [editing, setEditing] = useState<string>()
  const edited = members.find((m) => m.teamCharId === editing)
  // (the KQM tab's rotation, the first time: a copy of Team optimize's)
  const kqmSetUp = storedTeamOpt.kqm?.attacks !== undefined
  const ownConstellations = useSimTeam(members).constellations
  useEffect(() => {
    if (mode !== 'kqm' || kqmSetUp) return
    copyRotationToKqm(database, teamId, ownConstellations)
    database.teams.initializeSettings(teamId, (team) => {
      team.teamOpt ??= initTeamOpt()
      kqmRotationSetUp(team.teamOpt)
    })
  }, [database, mode, kqmSetUp, teamId, ownConstellations])
  // (its own switches and enemy too, once: a copy of the team's)
  const kqmOwnReady =
    storedTeamOpt.kqm?.teamConditional !== undefined &&
    storedTeamOpt.kqm?.enemy !== undefined
  useEffect(() => {
    if (mode !== 'kqm' || !kqmSetUp || kqmOwnReady) return
    kqmOwnSetUp(database, teamId)
  }, [mode, kqmSetUp, kqmOwnReady, database, teamId])
  // (Team optimize's: its switches, and the buffs its rotation times)
  const buffs = useTeamOptBuffs(teamId, teamData, storedTeamOpt.attacks)
  const kqmSwitchBuffs = useKqmSwitchBuffs(
    teamId,
    teamData,
    mode === 'kqm' ? storedTeamOpt.kqm : undefined
  )
  // the rotation with the builds equipped now: Team optimize's only (KQM theorycrafting never
  // counts or shows the members' own builds)
  // (Wolf's Gravestone's uptime against the enemy, as a run counts it: from the fight below)
  const [wolfStates, setWolfStates] = useState<RunAttackState[]>()
  const {
    state,
    status,
    run,
    adopt,
    cancel,
    clear,
    requirementsKey,
    inputsKey,
    gearKey,
    gearChanged,
    sessionOf,
    rankEquipment,
  } = useTeamOptRun(teamId)
  const [evaluation, evaluationSettings, evaluationTime] = useCurrentEvaluation(
    teamId,
    teamOpt,
    // (not with new gear and the old one's effects, for the moment its writer takes to play it)
    mode === 'inventory' && !changedMembers(database, teamId)
      ? teamData
      : undefined,
    requirementsKey,
    inputsKey,
    wolfStates
  )
  const kqm = useKqmRun(teamId)
  const kqmRunning = kqm.state.type === 'running'
  // (it goes on from a found rotation's quick builds: another one can be picked meanwhile)
  const kqmFinishing = kqm.state.type === 'running' && !!kqm.state.isFinishing
  // either run in progress: the settings stay as they are
  const running = state.type === 'running' || kqmRunning
  const { moveMembers, said } = useMoveMembers()
  const onMove = useCallback(
    (ids: string[]) => moveMembers(teamId, ids),
    [moveMembers, teamId]
  )
  const { partyProps, headProps } = useMemberDrag({
    ids: members.map((m) => m.teamCharId),
    onMove: running ? undefined : onMove,
  })
  const rotationTitleId = useId()
  const rotationBodyId = useId()
  // (as set for this team, else the default: damage is also shown per second)
  const rotationTime = teamOpt.rotationTime ?? defaultRotationTime
  // who is on the field by default: as chosen, else the team's first member (as in the app)
  const onField =
    teamOpt.onField && members.some((m) => m.characterKey === teamOpt.onField)
      ? teamOpt.onField
      : members[0]?.characterKey

  const attackCount = members.reduce(
    (n, m) => n + (teamOpt.attacks[m.characterKey]?.length ?? 0),
    0
  )
  // the first visit (no attacks, no written rotation, no choice made yet): the start screen
  const writtenRotation = useAppliedRotation(
    rotationIdOf(teamId, mode === 'kqm')
  )
  const { manual, chooseManual } = useManualStart(teamId, mode === 'kqm')
  // (each tab: its own rotation)
  const showStart = !attackCount && !writtenRotation && !manual
  const importAttacks = (rotation: TeamRotation) => {
    if (running) return
    database.teams.set(teamId, (team) => {
      const draft = structuredClone(team.teamOpt ?? initTeamOpt())
      const update: TeamOptUpdate = (view) => {
        applyTeamRotation(
          view,
          rotation,
          members.map((member) => member.characterKey)
        )
        if (mode === 'kqm') clearKqmSwitches(view.kqm, rotation.rotationBuffs)
      }
      const updateTab = mode === 'kqm' ? kqmRotationUpdate(update) : update
      team.teamOpt = updateTab(draft) ?? draft
      const document = ((team.rotationDocuments ??= {})[mode] ??= {})
      if (document.Text) document.UseAttacks = '1'
    })
  }
  // (each tab can take the other's rotation, when the other has one and it is not the same)
  const sameRotations = useSameRotations(teamId)
  const hasAttacks = (attacks: TeamOpt['attacks'] | undefined) =>
    members.some(({ characterKey }) => !!attacks?.[characterKey]?.length)
  const canCopyInventoryRotation =
    mode === 'kqm' && !sameRotations && hasAttacks(storedTeamOpt.attacks)
  const canCopyKqmRotation =
    mode !== 'kqm' && !sameRotations && hasAttacks(storedTeamOpt.kqm?.attacks)
  const copyKqmRotation = () => {
    const undo = keepRotations(database, teamId)
    copyRotationFromKqm(database, teamId)
    showUndoToast({
      message: t(
        'teamOpt.copiedFromKqm',
        'Rotation copied from KQM Theorycrafting'
      ),
      undo,
    })
  }
  const copyInventoryRotation = () => {
    const undo = keepRotations(database, teamId)
    copyRotationToKqm(database, teamId, ownConstellations, true)
    setStoredTeamOpt((draft) => {
      draft.kqm = {
        ...defaultTeamOptKqm,
        ...draft.kqm,
        attacks: structuredClone(draft.attacks),
        rotationTime: draft.rotationTime,
        onField: draft.onField,
      }
      clearKqmSwitches(draft.kqm, draft.rotationBuffs)
    })
    showUndoToast({
      message: t(
        'teamOpt.kqm.copiedFromTeam',
        'Rotation copied from Team optimize'
      ),
      undo,
    })
  }

  const optimizable = members.filter(
    (m) => !m.isTc && !teamOpt.keep.includes(m.characterKey)
  )
  // an imported team's members on its builds: those the player has run on their own gear
  const ownGear = team?.importedFrom
    ? teamLinkOwnGear(database, teamId)
    : undefined
  const poolSize = usePoolSize(members, teamOpt)
  const hasDirectStats = members.some(
    (member) =>
      member.isTc &&
      database.buildTcs.get(member.loadoutDatum.buildTcId)?.directStats
  )
  const calculateSelected =
    (hasDirectStats && (!poolSize || !optimizable.length)) ||
    (!!team?.importedFrom && members.every((member) => member.isTc))
  const [runDialog, setRunDialog] = useState(false)
  // (the Optimize gear dialog's timed set effects, worked out ahead: it opens on them)
  useTimedSetEffects(
    teamId,
    teamOpt,
    mode === 'inventory' && !runDialog ? 'idle' : 'never'
  )
  const startedHere = useRef<{ previous?: number; scroll: number }>()
  useEffect(() => setRunDialog(false), [mode])
  // (the members' attacks shown: a flag of its own, so flipping it doesn't re-render the page)
  const [rotationOpen] = useState(() => expandStore(!attackCount))
  // a written rotation just applied to an empty team: its members' long attack lists fold away
  // (the written rotation says it all; a click opens them)
  const hadAttacks = useRef(attackCount > 0)
  useEffect(() => {
    if (!hadAttacks.current && attackCount > 0 && writtenRotation)
      rotationOpen.set(false)
    hadAttacks.current = attackCount > 0
  }, [attackCount, writtenRotation, rotationOpen])
  const extraBuffsId = useId()
  const bonusCount = (stats: BonusStats | undefined) =>
    Object.values(stats ?? {}).filter((value) => !!value).length
  const characterBonusCount =
    mode === 'inventory'
      ? members.reduce(
          (count, m) => count + bonusCount(m.teamChar.bonusStats),
          0
        )
      : 0
  const extraCount =
    characterBonusCount +
    (['team', ...memberKeys] as const).reduce(
      (count, key) => count + bonusCount(teamOpt.bonusStats?.[key]),
      0
    )
  const [extraOpen, setExtraOpen] = useExtraBuffsOpen({
    mode,
    count: extraCount,
    off: !!teamOpt.extraBuffsOff,
  })
  const showExtraBuffs = () => {
    setExtraOpen(true)
    requestAnimationFrame(() =>
      document.getElementById(extraBuffsId)?.scrollIntoView({ block: 'start' })
    )
  }
  // (while it runs: its builds so far once it has some, else the last result)
  const roster = teamRoster(database, teamId)
  // (a run's builds: its members not on a theorycraft build, which it keeps as they are)
  const inventoryKeys = members
    .filter((m) => !m.isTc)
    .map((m) => m.characterKey)
  const kqmEarly = kqm.state.type === 'running' ? kqm.state.early : undefined
  const kqmDone =
    kqm.state.type === 'done'
      ? kqm.state
      : kqmRunning
        ? (kqmEarly ?? kqm.lastResult)
        : undefined
  const kqmResult =
    kqmDone &&
    sameBuildRoster(kqmDone.result.builds, memberKeys) &&
    (kqmDone.roster === undefined || sameRoster(kqmDone.roster, roster))
      ? kqmDone
      : undefined
  const revealKqm = useKqmReveal(kqm.state, () => {
    rotationOpen.set(false)
    if (mode === 'kqm')
      requestAnimationFrame(() =>
        document.getElementById(`kqm-results-${teamId}`)?.scrollIntoView({
          behavior: prefersReducedMotion() ? 'instant' : 'smooth',
          block: 'start',
        })
      )
  })
  // (as the versions list decides; `team` holds what it reads: settings, rotation and enemy)
  const kqmBaseStale = useMemo(
    () => !!kqmResult && !kqmRunCurrent(database, teamId, kqmResult),
    [database, teamId, kqmResult, team]
  )
  const kqmRotation = mode === 'kqm' && !kqmBaseStale ? kqmResult : undefined
  // the builds shown in the KQM results (the run's, or other equipment picked there): the rotation
  // they played, its damage, and each attack's buffs, read with those builds
  // (back on the page: as they were left, the picks included)
  const [kqmView, setKqmView] = useState<KqmResult | undefined>(() =>
    kqmResult ? kqmShownFor(teamId, kqmResult.result) : undefined
  )
  const viewedResult = useRef(kqmResult?.result)
  useEffect(() => {
    if (viewedResult.current === kqmResult?.result) return
    viewedResult.current = kqmResult?.result
    setKqmView(undefined)
  }, [kqmResult?.result])
  // (the results show their run also once the setup changed since: their timeline and its hit
  // windows still read with its builds, never the members' own)
  const kqmRun = mode === 'kqm' ? kqmResult : undefined
  const kqmRunShown = kqmRun ? (kqmView ?? kqmRun.result) : undefined
  const kqmRunAttacks =
    kqmRun &&
    (kqmRun.rotation === 'played' && kqmRunShown?.played
      ? kqmRunShown.played.attacks
      : kqmRun.runTeamOpt.attacks)
  const kqmShown = kqmRotation ? kqmRunShown : undefined
  const kqmRunErNeed = useMemo(
    () =>
      kqmRunShown &&
      Object.fromEntries(
        Object.entries(kqmRunShown.energyRecharge).map(([key, er]) => [
          key,
          er?.minimum,
        ])
      ),
    [kqmRunShown]
  )
  const kqmPlayed = kqmRotation?.rotation === 'played'
  const kqmAttacks = kqmRotation ? kqmRunAttacks : undefined
  const kqmRotationTime = kqmRotation
    ? ((kqmPlayed ? kqmShown?.played?.rotationTime : undefined) ??
      kqmRotation.runTeamOpt.rotationTime)
    : undefined
  // (its attacks, played or entered, are read with the KQM builds shown)
  const kqmRunOverrides = useMemo(
    () =>
      kqmRun && kqmRunShown
        ? kqmTeamOverrides(database, teamId, kqmRun.runTeamOpt, kqmRunShown)
        : undefined,
    [kqmRun, kqmRunShown, database, teamId]
  )
  const kqmOverrides = kqmRotation ? kqmRunOverrides : undefined
  const kqmBuffs = useKqmTeamBuffs(
    teamId,
    teamData,
    kqmRunOverrides,
    kqmRunShown
  )
  // (the weapon and sets each KQM build holds: the played attacks' other gear names no part)
  const kqmGear = useMemo(
    () =>
      kqmPlayed && kqmShown
        ? Object.fromEntries(
            Object.entries(kqmShown.builds).map(([ck, build]) => [
              ck,
              { weapon: build!.weapon.key, sets: build!.sets },
            ])
          )
        : undefined,
    [kqmPlayed, kqmShown]
  )
  // a result for another line-up is of no use
  const result =
    state.type === 'done' &&
    sameBuildRoster(state.result.builds, inventoryKeys) &&
    (state.roster === undefined || sameRoster(state.roster, roster))
      ? state
      : undefined
  const picked = result?.result
  // equipment picked by hand in a member's inspector (the best team build's), and the team with it
  // (as the results last settled on: a click there draws them first, the page after)
  const [teamPicked, setTeamPicked] = useState<TeamPicked>(NO_PICKS)
  const { picks, view: pickView } = teamPicked
  const [gearComparison, setGearComparison] = useState<TeamOptGearComparison>()
  const [inspected, setInspected] = useState<CharacterKey>()
  const inspectorRef = useRef<HTMLDivElement>(null)
  const sessionOfResult = useResultSession(result, sessionOf)
  const firstOptimized = result?.result.optimized[0]
  // biome-ignore lint/correctness/useExhaustiveDependencies: another result shown
  useEffect(() => {
    setTeamPicked({ picks: {} })
    setGearComparison(undefined)
    // (the biggest damage dealer's, as the KQM tab opens on its first member)
    setInspected(firstOptimized)
  }, [result?.savedAt])
  const hasPicks = !!gearComparison || Object.keys(picks).length > 0
  const shownBase = useMemo(
    () =>
      picked && gearComparison
        ? { ...picked, ...gearComparison }
        : pickView && picked && hasPicks
          ? { ...picked, ...pickView }
          : picked,
    [picked, gearComparison, pickView, hasPicks]
  )
  const inventoryRotationDocument = team?.rotationDocuments?.inventory
  // Expose the preview only while these are still the inputs it was requested for.
  const refreshInputs = useMemo(
    () => (mode === 'inventory' && shownBase && !running ? {} : undefined),
    [
      mode,
      shownBase,
      running,
      teamOpt,
      teamData,
      requirementsKey,
      inputsKey,
      gearKey,
      inventoryRotationDocument,
      enemyTeam,
      roster,
    ]
  )
  const refresh = useTeamOptRefresh(database, refreshInputs)
  const refreshed = refresh.state?.result
  const shown = useMemo(
    () =>
      shownBase && refreshed
        ? {
            ...shownBase,
            before: refreshed.before,
            after: refreshed.after,
            attacks: refreshed.attacks,
            rotationTime: refreshed.rotationTime,
            beforeRotationTime: refreshed.beforeRotationTime,
            energy: refreshed.energy,
            attackStates: refreshed.attackStates,
            writtenRotation: refreshed.writtenRotation,
          }
        : shownBase,
    [shownBase, refreshed]
  )
  const savedSettings = result?.teamOpt
  const resultSettings = refreshed ? teamOpt : (savedSettings ?? teamOpt)
  const replayedEnergyCalculator = refreshed
    ? refreshed.refreshedEnergyCalculator
    : !gearComparison && !pickView
      ? picked?.refreshedEnergyCalculator
      : undefined
  const resultAttacks =
    refreshed?.attacks ??
    gearComparison?.attacks ??
    pickView?.attacks ??
    picked?.attacks
  const baseResultTime =
    picked?.rotationTime ?? savedSettings?.rotationTime ?? rotationTime
  const shownResultTime =
    refreshed?.rotationTime ??
    gearComparison?.rotationTime ??
    pickView?.rotationTime ??
    baseResultTime
  const resultSettingsChanged = useMemo(
    () => !!result && runSettingsChanged(database, teamId, result, teamOpt),
    // (`team`: the written rotation is saved on it)
    [result, teamOpt, database, teamId, team]
  )
  const shownTeamOpt = useMemo(
    () => ({
      ...resultSettings,
      ...(resultAttacks && { attacks: resultAttacks }),
      ...(replayedEnergyCalculator && {
        energyCalculator: replayedEnergyCalculator,
      }),
      rotationTime: shownResultTime,
    }),
    [resultAttacks, replayedEnergyCalculator, shownResultTime, resultSettings]
  )
  // (each tab's rotation search, on the rotation's line and in its writer: with the builds shown;
  // a rotation it finds opens in the writer, to be played there and used)
  const kqmRunTeamOpt = kqmRotation?.runTeamOpt
  const memberNames = useMemberNames(members)
  /** The states a run gives every attack now (the fight's, set once it is worked out below) */
  const attackStatesNow = useRef<readonly RunAttackState[]>()
  /** The bonus stats a run ranks builds with now (`fightBuffs`, set once worked out below) */
  const fightBuffsNow = useRef<Partial<Record<CharacterKey, BonusStats>>>()
  /** The fight against the tab's enemy shown (`fightNow`, set once worked out below) */
  const searchFightNow = useRef<{ enemy: FightEnemy; team: FightTeam }>()
  const kqmSearchBase = useMemo<RotationSearchBase | undefined>(
    () =>
      kqmShown && kqmRunTeamOpt
        ? {
            tab: 'kqm',
            result: kqmShown,
            teamOpt: kqmRunTeamOpt,
            seconds: kqmResult?.seconds,
            rotationKey: kqmResult?.rotationKey,
          }
        : undefined,
    [kqmShown, kqmRunTeamOpt, kqmResult?.seconds, kqmResult?.rotationKey]
  )
  const teamSearchBase = useMemo<RotationSearchBase | undefined>(
    () =>
      result && shown
        ? {
            tab: 'team',
            result: shown,
            teamOpt: shownTeamOpt,
            seconds: result.seconds,
            rotationKey: result.rotationKey,
            rankingBonusStats: fightBuffsNow,
          }
        : undefined,
    [result, shown, shownTeamOpt]
  )
  const resultInputsChanged = useMemo(
    () => !!result && runInputsChanged(database, teamId, result, inputsKey),
    [result, inputsKey, database, teamId]
  )
  const teamBaseStale =
    !!result &&
    (gearChanged ||
      result.requirementsKey !== requirementsKey ||
      resultInputsChanged ||
      resultSettingsChanged ||
      enemyChanged(result.enemy))
  // The Team optimize result for the current rotation & settings (absent when none or stale)
  const teamShown =
    mode === 'inventory' && result && shown && (!teamBaseStale || refreshed)
      ? shown
      : undefined
  const teamShownTime = teamShown ? shownResultTime : rotationTime
  const shownTotal = teamShown ? teamShown.after.total : evaluation?.total
  // the DPS the Team page shows, beside a result's that differs from it: "Team DPS" is always the
  // gear the team has now
  const wornDps =
    evaluation &&
    formatRateFull(evaluation.total, evaluationTime ?? defaultRotationTime)
  const notWorn =
    !!teamShown &&
    (wornDps === undefined
      ? membersToEquip(database, teamId, teamShown).length > 0
      : wornDps !== formatRateFull(teamShown.after.total, teamShownTime))
  const searchBase = mode === 'kqm' ? kqmSearchBase : teamSearchBase
  const searchBaseStale = mode === 'kqm' ? kqmBaseStale : teamBaseStale
  const searchInput = useMemo(
    () => ({
      tab: mode === 'kqm' ? ('kqm' as const) : ('team' as const),
      teamId,
      base: searchBaseStale ? undefined : searchBase,
      teamOpt,
      attackStates: attackStatesNow,
      rankingBonusStats: fightBuffsNow,
      fight: searchFightNow,
    }),
    [mode, teamId, searchBase, searchBaseStale, teamOpt]
  )
  /**
   * What the tab's Burst scenarios start from: its rotation's last run, whichever of its builds
   * are looked at
   */
  const burstInput = useMemo(() => {
    let base: RotationSearchBase | undefined
    if (searchBaseStale) base = undefined
    else if (mode === 'kqm')
      base = kqmRotation && {
        tab: 'kqm',
        result: kqmRotation.result,
        teamOpt: kqmRotation.runTeamOpt,
        rotationKey: kqmRotation.rotationKey,
      }
    else if (result) {
      const { attacks, refreshedEnergyCalculator } = result.result
      base = {
        tab: 'team',
        result: result.result,
        teamOpt: {
          ...(result.teamOpt ?? teamOpt),
          ...(attacks && { attacks }),
          ...(refreshedEnergyCalculator && {
            energyCalculator: refreshedEnergyCalculator,
          }),
          rotationTime: baseResultTime,
        },
        rotationKey: result.rotationKey,
      }
    }
    return {
      tab: mode === 'kqm' ? ('kqm' as const) : ('team' as const),
      teamId,
      base,
      teamOpt,
      attackStates: attackStatesNow,
      rankingBonusStats: fightBuffsNow,
    }
  }, [
    mode,
    teamId,
    kqmRotation,
    result,
    baseResultTime,
    searchBaseStale,
    teamOpt,
  ])
  /** A Burst plan made the tab's own: its rotation, its Burst cadences and its builds */
  const takeBursts = useCallback(
    async ({
      rotation,
      saved,
      burstEvery,
      run,
      dps,
      isYours,
    }: UsedBurstPlan) => {
      revealKqm(mode === 'kqm')
      const undo = await applyFoundRotation({
        database,
        gender,
        i18n: namesI18n,
        teamId,
        tab: mode === 'kqm' ? 'kqm' : 'team',
        rotation,
        saved,
        burstEvery,
        run,
        adoptTeamRun: adopt,
      })
      if (!undo) {
        revealKqm(false)
        return false
      }
      showUndoToast({
        message: isYours
          ? t('teamOpt.bursts.usedBuilds', 'Builds in use')
          : t(
              'teamOpt.search.usedWithBuilds',
              'Rotation and its builds in use'
            ),
        detail: t('teamOpt.bursts.usedDps', {
          defaultValue: '{{dps}} DPS, as it was listed.',
          dps: formatRateFull(dps, 1),
        }),
        undo,
      })
      return true
    },
    [database, gender, namesI18n, teamId, mode, adopt, revealKqm, t]
  )
  /** A rotation a search found made the tab's own, its first rotation and its builds with it */
  const takeFound = useCallback(
    async ({ rotation, saved, withBuilds }: UsedRotation) => {
      revealKqm(mode === 'kqm' && withBuilds)
      const undo = await applyFoundRotation({
        database,
        gender,
        i18n: namesI18n,
        teamId,
        tab: mode === 'kqm' ? 'kqm' : 'team',
        rotation,
        saved,
        run: withBuilds ? rotation.run : undefined,
        attackStates: attackStatesNow.current,
        adoptTeamRun: adopt,
      })
      if (!undo) {
        revealKqm(false)
        return false
      }
      const { run } = rotation
      const dps = formatRateFull(rotation.dps, 1)
      showUndoToast({
        message: withBuilds
          ? t('teamOpt.search.usedWithBuilds', 'Rotation and its builds in use')
          : t('teamOpt.search.usedAlone', 'Rotation in use'),
        detail: withBuilds
          ? run?.tab === 'kqm' && run.isUnfinished
            ? t('teamOpt.search.usedQuick', {
                defaultValue:
                  '{{dps}} DPS, as the search listed it. The tab now looks for better builds.',
                dps,
              })
            : t('teamOpt.search.usedDps', {
                defaultValue: '{{dps}} DPS, as the search listed it.',
                dps,
              })
          : t(
              'teamOpt.search.usedGenerate',
              'Generate builds to see its DPS with your settings as they are now.'
            ),
        undo,
      })
      return true
    },
    [database, gender, namesI18n, teamId, mode, adopt, revealKqm, t]
  )
  const writerSearch = useCallback<WriterSearch>(
    ({ text, names, setRotation, setTiming, saved, onClose, closeWriter }) => (
      <RotationSearchDialog
        {...searchInput}
        text={text}
        names={names}
        savedOverride={saved}
        onTiming={setTiming}
        onClose={onClose}
        onUse={async (found) => {
          const isUsed = await takeFound(found)
          if (isUsed) closeWriter()
          return isUsed
        }}
        onWrite={setRotation}
      />
    ),
    [searchInput, takeFound]
  )
  // the rotation written as text (inline), and its writer dialog with Undo
  const writer = useRotationWriter({
    teamId,
    members,
    setTeamOpt,
    teamData,
    kqm: mode === 'kqm' ? (teamOpt.kqm ?? defaultTeamOptKqm) : undefined,
    kqmBuilds: mode === 'kqm' ? kqmShown?.builds : undefined,
    kqmBuffs: mode === 'kqm' && kqmRotation ? kqmBuffs : undefined,
    kqmOverrides: mode === 'kqm' ? kqmOverrides : undefined,
    search: writerSearch,
  })
  const timingSetting = useTimingSetting({
    teamId,
    members,
    setTeamOpt,
    writer,
    kqm: mode === 'kqm' ? (teamOpt.kqm ?? defaultTeamOptKqm) : undefined,
  })
  // (the rotation's time: at the end of the written rotation's line; without one, attacks entered by
  // hand, in the row below)
  // attacks entered by hand: who is on the field for them, by default
  const handOnField =
    members.length > 1 &&
    !!onFieldByHand(
      teamOpt,
      members.map((m) => m.characterKey)
    )
  const rotationTimeInput = (compact: boolean) => (
    <RotationTimeInput
      compact={compact}
      {...rotationTimeReadout(
        rotationTime,
        teamShown,
        kqmPlayed ? (kqmRotationTime ?? rotationTime) : undefined
      )}
      disabled={running}
      onChange={(seconds) =>
        setTeamOpt((o) => {
          if (seconds && seconds !== defaultRotationTime)
            o.rotationTime = seconds
          else delete o.rotationTime
        })
      }
    />
  )
  // the settings the damage shown was found with (the KQM builds' played, or the equipped builds')
  const shownSettings = useMemo(
    () =>
      mode !== 'kqm'
        ? evaluationSettings
        : kqmOverrides && kqmAttacks
          ? {
              ...kqmOverrides,
              arts: kqmOverrides.arts ?? {},
              attacks: kqmAttacks,
            }
          : undefined,
    [mode, kqmOverrides, kqmAttacks, evaluationSettings]
  )
  const {
    applications,
    fight: fightNow,
    states: enemyStates,
  } = useTeamFight({
    teamId,
    members,
    enemy: enemyTeam,
    dataEnemy: team?.enemyOverride,
    kqm: mode === 'kqm' ? (teamOpt.kqm ?? defaultTeamOptKqm) : undefined,
    kqmBuilds: mode === 'kqm' ? kqmShown?.builds : undefined,
    kqmOverrides,
    evaluation: mode === 'kqm' ? kqmShown?.after : evaluation,
    settings: shownSettings,
    attacks: mode === 'kqm' ? kqmAttacks : teamOpt.attacks,
    teamData,
    rotationTime:
      mode === 'kqm' ? (kqmRotationTime ?? rotationTime) : rotationTime,
  })
  const resultEnemy = useMemo(
    () => (refreshed && enemyTeam ? runEnemyOf(enemyTeam) : result?.enemy),
    [refreshed, enemyTeam, result?.enemy]
  )
  const resultFightEnemy =
    resultEnemy && team && sameRunEnemy(resultEnemy, team) ? team : resultEnemy
  const resultOpening =
    !!applications?.opening && startsWithoutEnergy(resultFightEnemy)
  attackStatesNow.current = enemyStates
  const recalculateDps = () => {
    if (!shownBase) return
    const { builds, weapons, optimized } = shownBase
    void refresh.run({
      teamId,
      gender,
      teamOpt: { ...teamOpt, rotationTime },
      rotation: teamRunRotationForRun(database, gender, namesI18n, teamId),
      attackStates: attackStatesNow.current,
      maxWorkers: 1,
      lowImpact: true,
      refreshFrom: { builds, weapons, optimized },
    })
  }
  // (the equipped builds' figures get them too, as a run's)
  useSettledStates(enemyStates, setWolfStates)
  // the Moongecko's Disentangled (+15% CRIT Rate, +50% DMG Bonus) averaged over the fight's damage
  // time, added while a run ranks builds: a build then leaves room for its CRIT Rate
  const fightBuffs = useMemo(() => {
    const share = fightBuffShare(
      enemyTeam && fightNow ? enemyFight(enemyTeam, fightNow) : undefined
    )
    return share
      ? Object.fromEntries(
          members.map((m) => [m.characterKey, { ...share.bonus }])
        )
      : undefined
  }, [enemyTeam, fightNow, members])
  fightBuffsNow.current = fightBuffs
  searchFightNow.current =
    enemyTeam && fightNow ? { enemy: enemyTeam, team: fightNow } : undefined
  const setAttacks = useCallback(
    (characterKey: CharacterKey) =>
      (update: (attacks: TeamOptAttack[]) => TeamOptAttack[]) => {
        if (running) return
        noteHandEdit(database, teamId, mode === 'kqm')
        const shownAttacks = teamShown ? shownTeamOpt.attacks : undefined
        const shownTime = teamShown ? shownTeamOpt.rotationTime : undefined
        setTeamOpt((o) => {
          // (an edit of the shown result's attacks keeps all of them and their time: the members'
          // saved attacks may be from another play of the rotation)
          if (shownAttacks) {
            for (const [key, list] of Object.entries(shownAttacks) as [
              CharacterKey,
              TeamOptAttack[] | undefined,
            ][])
              if (key !== characterKey && list)
                o.attacks[key] = structuredClone(list)
            if (shownTime) o.rotationTime = shownTime
          }
          o.attacks[characterKey] = update(
            shownAttacks?.[characterKey] ?? o.attacks[characterKey] ?? []
          )
        })
      },
    [
      setTeamOpt,
      running,
      teamShown,
      shownTeamOpt.attacks,
      shownTeamOpt.rotationTime,
      database,
      teamId,
      mode,
    ]
  )
  // the shown builds' rotation timeline: the written rotation played with their weapons and sets,
  // an attack's figures read with their builds (as the run counted them)
  const shownBuilds = shown?.builds
  const shownWeapons = shown?.weapons
  const shownGear = useMemo(
    () =>
      shownBuilds && shownWeapons
        ? teamOptResultGear(database, teamId, {
            builds: shownBuilds,
            weapons: shownWeapons,
          })
        : undefined,
    [database, teamId, shownBuilds, shownWeapons]
  )
  const shownSimGear = useMemo(() => {
    if (!shownGear) return undefined
    const gear: Partial<Record<CharacterKey, SimGear>> = {}
    for (const [ck, arts] of Object.entries(shownGear.arts)) {
      const sets: Record<string, number> = {}
      for (const art of arts ?? [])
        sets[art.setKey] = (sets[art.setKey] ?? 0) + 1
      const weapon = shownGear.weapons[ck as CharacterKey]
      gear[ck as CharacterKey] = {
        sets,
        weapon: weapon?.key,
        refinement: weapon?.refinement,
      }
    }
    return gear
  }, [shownGear])
  const shownOverrides = useMemo(
    () =>
      shownGear && {
        ...shownGear,
        mainStatAssumptionLevel: shownTeamOpt.assumeMaxMain ? 20 : 0,
        ...teamOptExtraBuffs(shownTeamOpt, memberKeys),
      },
    [shownGear, shownTeamOpt, memberKeys]
  )
  // (a result's views list the buffs of its builds: the weapons and sets it picked are in use)
  const resultBuffs = useTeamOptResultBuffs(
    teamId,
    teamData,
    mode === 'inventory' ? shownOverrides : undefined,
    shownTeamOpt.attacks
  )
  // The buffs an attack lists: the KQM builds' when a KQM result is shown; on the KQM tab
  // without one, the team's own without the passives of gear (KQM never shows the members' own
  // builds); Team optimize's result's builds while its attacks are shown
  const rotationBuffs = useMemo(
    () =>
      mode === 'kqm'
        ? kqmRotation
          ? kqmBuffs
          : kqmSwitchBuffs
        : teamShown && resultBuffs
          ? resultBuffs
          : buffs,
    [mode, kqmRotation, kqmBuffs, kqmSwitchBuffs, teamShown, resultBuffs, buffs]
  )
  // the shown builds in the Moongecko's Radiant Cocoon and Disentangled, when the run's enemy is it
  const resultCocoonSettings = useMemo(
    () =>
      shownOverrides &&
      resultEnemy &&
      (appliedStygianPreset(resultEnemy) || resultOpening)
        ? { ...shownOverrides, attacks: shownTeamOpt.attacks }
        : undefined,
    [shownOverrides, resultEnemy, shownTeamOpt.attacks, resultOpening]
  )
  const resultCocoon = useCocoonEvaluations(teamId, resultCocoonSettings, {
    cocoon:
      !!resultEnemy &&
      appliedStygianPreset(resultEnemy)?.boss.id === MOONGECKO_BOSS,
    opening: resultOpening ? applications?.opening?.attacks : undefined,
    steady: resultOpening ? applications?.steady?.attacks : undefined,
  })
  // Reveal only a result that this visit started. Rankings and restored results stay in place.
  const resultTime = result?.savedAt
  useEffect(() => {
    if (mode !== 'inventory') startedHere.current = undefined
    if (
      !startedHere.current ||
      resultTime === undefined ||
      resultTime === startedHere.current.previous
    )
      return
    const { scroll } = startedHere.current
    startedHere.current = undefined
    const frame = requestAnimationFrame(() => {
      if (
        document.hidden ||
        document.activeElement?.matches(':focus-visible') ||
        Math.abs(window.scrollY - scroll) > 80
      )
        return
      rotationOpen.set(false)
      document.getElementById(`teamopt-results-${teamId}`)?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
        block: 'start',
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [mode, resultTime, teamId, rotationOpen])

  const allowedSets = useAllowedSets(teamId)
  const failureText = useFailureText()
  const kqmStartedHere = useRef<boolean>()
  const startKqmRun = () => {
    kqmStartedHere.current = true
    revealKqm()
    kqm.run(savedKqmSettings(database.teams.get(teamId)?.teamOpt), enemyStates)
  }
  // (what the last run did, for "Try again")
  const ranSelected = useRef(calculateSelected)
  const startInventoryRun = (useSelectedBuilds = calculateSelected) => {
    ranSelected.current = useSelectedBuilds
    startedHere.current = {
      previous: resultTime,
      scroll: window.scrollY,
    }
    void run(enemyStates, fightBuffs, useSelectedBuilds)
  }
  const openInventoryRun = () => {
    if (calculateSelected) startInventoryRun()
    else setRunDialog(true)
  }

  if (!members.length)
    return (
      <>
        {lineup.dialogs}
        <EmptyTeam onSetup={lineup.pickAll} />
      </>
    )

  return (
    // each section is its own panel on the page; KQM's are steps (rotation, setup, builds), further apart
    <Box
      ref={workspaceRef}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: mode === 'kqm' ? { xs: 2.5, sm: 3.5 } : 2,
      }}
    >
      {lineup.dialogs}
      {said}
      {edited && (
        <MemberDialog
          teamId={teamId}
          member={edited}
          teamData={teamData}
          onChangeCharacter={() => {
            setEditing(undefined)
            lineup.actionsOf(edited.teamCharId).onChangeCharacter()
          }}
          onClose={() => setEditing(undefined)}
        />
      )}
      {kqmTheorycraftingEnabled && mode === 'kqm' && (
        <>
          <Box sx={{ alignSelf: { xs: 'flex-start', sm: 'flex-end' } }}>
            <VersionsButton teamId={teamId} />
          </Box>
          <VersionsDrawer teamId={teamId} />
        </>
      )}
      {/* the rotation: what it is with its actions and figures, then its settings, then the team */}
      <Box
        component="section"
        aria-labelledby={rotationTitleId}
        sx={{
          ...sectionSx,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 1.25,
            rowGap: 1.25,
            minHeight: 36,
            ...(!showStart && { pb: 1.5, borderBottom: hairline }),
          }}
        >
          {mode === 'kqm' ? (
            <Box sx={{ mr: 0.25 }}>
              <StepTitle
                step={1}
                id={rotationTitleId}
                info={t(
                  'teamOpt.rotation.about',
                  'Add each member’s attacks and how often they hit in one rotation. A rotation you write times the buffs for you. Open an attack to turn off one that is not up during it, to put it in another state, or to limit one to its first hits (Shenhe’s quills, a buff that runs out).'
                )}
              >
                {t('teamOpt.rotation.title', 'Rotation')}
              </StepTitle>
            </Box>
          ) : (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                mr: 0.25,
              }}
            >
              <Typography
                id={rotationTitleId}
                component="h2"
                sx={{ ...type.section, whiteSpace: 'nowrap' }}
              >
                {t('teamOpt.rotation.title', 'Rotation')}
              </Typography>
              <InfoTooltipInline
                title={t(
                  'teamOpt.rotation.about',
                  'Add each member’s attacks and how often they hit in one rotation. A rotation you write times the buffs for you. Open an attack to turn off one that is not up during it, to put it in another state, or to limit one to its first hits (Shenhe’s quills, a buff that runs out).'
                )}
              />
            </Box>
          )}
          {/* (the start screen has its own ways in: search, write, add attacks, import) */}
          {!showStart && (
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 1.25,
                // (on phones a row of their own, filled)
                flexBasis: { xs: '100%', sm: 'auto' },
                '& > span': { display: 'flex', flexGrow: { xs: 1, sm: 0 } },
                '& .MuiButton-root': { flexGrow: 1 },
              }}
            >
              <RotationConfigureButton writer={writer} disabled={running} />
              <RotationSearch
                {...searchInput}
                text={writtenRotation}
                names={memberNames}
                onTiming={timingSetting.setTiming}
                onUse={takeFound}
                onWrite={writer.openRotation}
              >
                {(open) => (
                  <RotationSearchButton
                    onClick={open}
                    disabled={running && !kqmFinishing}
                  />
                )}
              </RotationSearch>
            </Box>
          )}
          {!showStart && canCopyInventoryRotation && (
            <Tooltip
              arrow
              title={t(
                'teamOpt.kqm.copyRotationTip',
                'Replace the KQM rotation with the Team optimize rotation'
              )}
            >
              <span>
                <Button
                  size="small"
                  variant="outlined"
                  color="inherit"
                  startIcon={<SyncAltRoundedIcon />}
                  onClick={copyInventoryRotation}
                  disabled={running}
                  sx={copyRotationSx}
                >
                  {t('teamOpt.kqm.copyRotation', 'Copy from Team optimize')}
                </Button>
              </span>
            </Tooltip>
          )}
          {!showStart && canCopyKqmRotation && (
            <Tooltip
              arrow
              title={t(
                'teamOpt.copyKqmRotationTip',
                'Replace the Team optimize rotation with the KQM Theorycrafting rotation'
              )}
            >
              <span>
                <Button
                  size="small"
                  variant="outlined"
                  color="inherit"
                  startIcon={<SyncAltRoundedIcon />}
                  onClick={copyKqmRotation}
                  disabled={running}
                  sx={copyRotationSx}
                >
                  {t('teamOpt.copyKqmRotation', 'Copy from KQM Theorycrafting')}
                </Button>
              </span>
            </Tooltip>
          )}
          {/* juanlab: find the best teams (KQM's is with its Setup's run controls) */}
          {mode === 'inventory' && (
            <BestTeamsButton teamId={teamId} kqm={false} disabled={running} />
          )}
          <Box sx={{ flexGrow: 1 }} />
          {!!attackCount &&
            (mode === 'inventory' ? (
              <HeaderStats
                total={shownTotal}
                rotationTime={teamShownTime}
                source={
                  teamShown ? (hasPicks ? 'picked' : 'optimized') : 'current'
                }
                notWorn={notWorn}
                wornDps={wornDps}
              />
            ) : (
              kqmShown && (
                <HeaderStats
                  total={kqmShown.after.total}
                  rotationTime={kqmRotationTime ?? rotationTime}
                  source={kqmView ? 'picked' : 'optimized'}
                />
              )
            ))}
          {/* (moving the rotation in and out: at the right end, apart from writing it) */}
          {!showStart && (
            <RotationTransfer
              members={members}
              teamOpt={teamOpt}
              onImport={importAttacks}
              hasWrittenRotation={!!writtenRotation}
              disabled={running}
            />
          )}
        </Box>
        {mode === 'inventory' && (
          <ImportStrip
            members={members}
            source={team?.importedFrom}
            dps={
              shownTotal && teamShownTime
                ? shownTotal / teamShownTime
                : undefined
            }
            disabled={running}
          />
        )}
        {writer.element}
        {showStart ? (
          // the first visit: how to start (write the rotation, or enter attacks by hand)
          <TeamOptimizeStart
            members={members.map((m) => m.characterKey)}
            search={(tile) => (
              <RotationSearch
                {...searchInput}
                text=""
                names={memberNames}
                onTiming={timingSetting.setTiming}
                onUse={takeFound}
                onWrite={writer.openRotation}
              >
                {tile}
              </RotationSearch>
            )}
            onWrite={writer.openWriter}
            onManual={chooseManual}
            onGcsim={writer.openGcsim}
            copy={
              canCopyInventoryRotation
                ? {
                    label: t(
                      'teamOpt.kqm.copyRotation',
                      'Copy from Team optimize'
                    ),
                    tip: t(
                      'teamOpt.kqm.separateRotation',
                      'KQM uses its own rotation. You can copy the current Team optimize rotation here.'
                    ),
                    onClick: copyInventoryRotation,
                  }
                : canCopyKqmRotation
                  ? {
                      label: t(
                        'teamOpt.copyKqmRotation',
                        'Copy from KQM Theorycrafting'
                      ),
                      tip: t(
                        'teamOpt.copyKqmRotationStartTip',
                        'Team optimize uses its own rotation. You can copy the KQM Theorycrafting rotation here.'
                      ),
                      onClick: copyKqmRotation,
                    }
                  : undefined
            }
            disabled={running}
            footer={
              <RotationTransfer
                importOnly
                members={members}
                teamOpt={teamOpt}
                onImport={importAttacks}
                hasWrittenRotation={false}
                disabled={running}
              />
            }
          />
        ) : (
          <>
            {/* the rotation as text: read as its steps (a click opens the writer), its time at
                the end */}
            <RotationInline
              trailing={
                <>
                  <BurstScenarioButton
                    {...burstInput}
                    text={writtenRotation}
                    names={memberNames}
                    disabled={running}
                    onUse={takeBursts}
                  />
                  <Box
                    aria-hidden
                    sx={{
                      // (on phones what follows it is on the next row)
                      display: { xs: 'none', sm: 'block' },
                      width: '1px',
                      height: 16,
                      mx: 0.375,
                      bgcolor: tokens.hairlineStrong,
                      flexShrink: 0,
                    }}
                  />
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      maxWidth: '100%',
                      minWidth: 0,
                    }}
                  >
                    <RotationsSetting {...timingSetting} disabled={running} />
                    {rotationTimeInput(true)}
                  </Box>
                </>
              }
              teamId={teamId}
              members={members}
              setTeamOpt={setTeamOpt}
              writer={writer}
              replaces={!!attackCount}
              disabled={running}
              kqm={
                mode === 'kqm' ? (teamOpt.kqm ?? defaultTeamOptKqm) : undefined
              }
              kqmBuilds={mode === 'kqm' ? kqmShown?.builds : undefined}
            />
            {/* the rotation's settings, in one row of labelled controls (with a written rotation its
                time and count are on its line: only what is left, if anything) */}
            {(!writtenRotation.trim() || handOnField) && (
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  columnGap: 2,
                  rowGap: 1,
                  minHeight: 34,
                }}
              >
                {!writtenRotation.trim() && rotationTimeInput(false)}
                {/* (a written rotation says who is on the field for each of its attacks: only
                    attacks entered by hand use this) */}
                {handOnField && onField && (
                  <OnFieldPicker
                    members={members}
                    value={onField}
                    disabled={running}
                    onChange={(characterKey) =>
                      setTeamOpt((o) => {
                        if (characterKey === members[0]?.characterKey)
                          delete o.onField
                        else o.onField = characterKey
                      })
                    }
                  />
                )}
              </Box>
            )}
            {/* one panel for the team: folded, a line per member; open, a column per member with
              hairlines between them */}
            <Box
              sx={{
                ...insetSx,
                overflow: 'hidden',
                containerType: 'inline-size',
              }}
            >
              <Box
                id={rotationBodyId}
                {...partyProps}
                sx={{
                  ...partyMoveSx,
                  minWidth: 0,
                  display: 'grid',
                  gap: '1px',
                  // (the hairlines between the members: the grid's gaps over this colour)
                  bgcolor: tokens.hairline,
                  gridTemplateColumns: 'minmax(0, 1fr)',
                  '@container (min-width: 520px)': {
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  },
                  '@container (min-width: 1040px)': {
                    gridTemplateColumns: `repeat(${Math.min(4, members.length)}, minmax(0, 1fr))`,
                  },
                }}
              >
                {members.map((member) => (
                  <MemberRotation
                    key={member.characterKey}
                    teamId={teamId}
                    member={member}
                    teamData={teamData}
                    attacks={
                      (mode === 'kqm'
                        ? (kqmAttacks ?? teamOpt.attacks)
                        : teamShown
                          ? shownTeamOpt.attacks
                          : teamOpt.attacks)[member.characterKey] ?? []
                    }
                    setAttacks={setAttacks(member.characterKey)}
                    evaluation={
                      mode === 'inventory'
                        ? (teamShown?.after ?? evaluation)
                        : kqmShown?.after
                    }
                    figures={mode === 'inventory'}
                    played={kqmPlayed}
                    overrides={
                      mode === 'kqm'
                        ? kqmOverrides
                        : teamShown
                          ? shownOverrides
                          : undefined
                    }
                    gear={
                      mode === 'kqm'
                        ? kqmGear
                        : teamShown
                          ? shownSimGear
                          : undefined
                    }
                    buffs={buffsForAttacker(rotationBuffs, member.characterKey)}
                    mainStatAssumptionLevel={teamOpt.assumeMaxMain ? 20 : 0}
                    members={members}
                    onField={onField ?? member.characterKey}
                    rotationTime={
                      mode === 'kqm'
                        ? (kqmRotationTime ?? rotationTime)
                        : teamShownTime
                    }
                    expandStore={rotationOpen}
                    onToggle={attackCount ? rotationOpen.toggle : undefined}
                    disabled={running}
                    onEdit={
                      mode === 'inventory'
                        ? () => setEditing(member.teamCharId)
                        : undefined
                    }
                    head={headProps(member.teamCharId)}
                  />
                ))}
              </Box>
            </Box>
            {/* the enemy the damage is for (the team's), as KQM's setup shows it: above the extra
                buffs, in the footer (KQM: in its setup, beside the members) */}
            {mode !== 'kqm' && (
              <Box sx={{ pt: 1.25, mt: 0.25, borderTop: hairline }}>
                <EnemySetup
                  teamId={teamId}
                  fight={fightNow}
                  disabled={running}
                />
              </Box>
            )}
            {/* (not beside an older save's attacks, about to be played with the buffs it times) */}
            {mode === 'inventory' &&
              teamData &&
              !!attackCount &&
              !untimedRotation(database, teamId) && (
                <BuffSwitches
                  teamId={teamId}
                  teamData={teamData}
                  teamOpt={teamOpt}
                  settings={evaluationSettings}
                  attackStates={enemyStates}
                  disabled={running}
                />
              )}
            {/* buffs the game data does not have (food, an Abyss blessing…): the panel's footer */}
            <Box id={extraBuffsId}>
              <Disclosure
                label={t(
                  'teamOpt.bonus.advanced',
                  'Extra buffs (food, blessings…)'
                )}
                count={
                  teamOpt.extraBuffsOff
                    ? t('teamOpt.extra.off', 'Off')
                    : extraCount > 0
                      ? t('teamOpt.extra.count', {
                          defaultValue: '{{count}} buffs',
                          count: extraCount,
                        })
                      : undefined
                }
                action={
                  <Tooltip
                    title={t(
                      'teamOpt.extra.switchTip',
                      'Off: none of the extra buffs count, nor the members’ own bonus stats, while they stay saved'
                    )}
                  >
                    <Switch
                      size="small"
                      checked={!teamOpt.extraBuffsOff}
                      disabled={running}
                      onChange={(e) =>
                        setTeamOpt((o) => {
                          if (e.target.checked) delete o.extraBuffsOff
                          else o.extraBuffsOff = true
                        })
                      }
                      inputProps={{
                        'aria-label': t(
                          'teamOpt.extra.switch',
                          'Use the extra buffs'
                        ),
                      }}
                    />
                  </Tooltip>
                }
                info={t(
                  'teamOpt.extra.info',
                  'Buffs the game data does not have, like food, an Abyss blessing or your own numbers. For the whole team or one member: they count on its hits and in its stats and requirements.'
                )}
                open={extraOpen}
                onToggle={() => setExtraOpen((open) => !open)}
                sx={{ ml: -0.25, pt: 1.5, borderTop: hairline }}
              >
                {teamOpt.extraBuffsOff && (
                  <Typography
                    sx={{ fontSize: 13, color: 'text.secondary', mb: 1 }}
                  >
                    {t(
                      'teamOpt.extra.offNote',
                      'Off: Team optimize leaves these out, and the members’ own bonus stats too. They stay saved for when you turn it back on.'
                    )}
                  </Typography>
                )}
                <ExtraBuffs
                  members={members}
                  teamOpt={teamOpt}
                  setTeamOpt={setTeamOpt}
                  disabled={running}
                  showCharacterBonuses={mode === 'inventory'}
                />
              </Disclosure>
            </Box>
          </>
        )}
      </Box>

      {/* the team's members and their gear, below the rotation they play: what Team optimize
          optimizes or keeps */}
      {mode === 'inventory' && (
        <MembersPanel
          teamId={teamId}
          members={members}
          teamData={teamData}
          roster={lineup}
          onEdit={(member) => setEditing(member.teamCharId)}
          keep={teamOpt.keep}
          onKeepChange={(characterKey, kept) =>
            setTeamOpt((o) => {
              o.keep = kept
                ? o.keep.includes(characterKey)
                  ? o.keep
                  : [...o.keep, characterKey]
                : o.keep.filter((k) => k !== characterKey)
            })
          }
          running={running}
          onMove={running ? undefined : onMove}
          ownGear={ownGear}
          onBuilds={(own) =>
            own
              ? teamLinkUseOwnGear(database, teamId)
              : teamLinkUseImported(database, teamId)
          }
          actions={
            <DirectStatsButton
              teamId={teamId}
              members={members}
              disabled={running}
            />
          }
        />
      )}
      {kqmTheorycraftingEnabled && mode === 'kqm' && versionOf && (
        <VersionNote rootId={versionOf} teamId={teamId} />
      )}
      {kqmTheorycraftingEnabled && mode === 'kqm' && (
        <Box sx={{ ...sectionSx, p: 0 }}>
          <KqmSettings
            active={mode === 'kqm'}
            hasResult={!!kqmResult}
            runEr={
              kqmResult && !kqmBaseStale
                ? kqmResult.result.energyRecharge
                : undefined
            }
            runBuilds={kqmResult?.result.builds}
            disabled={running}
            canRun={!!attackCount}
            onStart={startKqmRun}
            teamId={teamId}
            members={members}
            teamData={teamData}
            teamOpt={teamOpt}
            setTeamOpt={setTeamOpt}
            fight={fightNow}
            onMove={onMove}
          />
        </Box>
      )}
      {/* before a run: what it searches (main stats, inventory, weapons, builds) */}
      {mode === 'inventory' &&
        (!calculateSelected || teamOpt.energySource === 'calculator') &&
        !runDialog && (
          <TeamEnergySync
            teamId={teamId}
            members={members}
            teamOpt={teamOpt}
            setTeamOpt={setTeamOpt}
          />
        )}
      {mode === 'inventory' && runDialog && (
        <RunDialog
          open
          onClose={() => setRunDialog(false)}
          onStart={() => startInventoryRun()}
          onEvaluate={
            hasDirectStats ? () => startInventoryRun(true) : undefined
          }
          teamId={teamId}
          members={members}
          teamData={teamData}
          teamOpt={teamOpt}
          setTeamOpt={setTeamOpt}
          poolSize={poolSize}
          // (an imported team: its builds can be run as they are)
          evaluateOnly={!!team?.importedFrom}
        />
      )}

      {mode === 'kqm' && kqm.interrupted !== undefined && (
        <KqmInterrupted
          startedAt={kqm.interrupted}
          hasResult={!!kqmResult}
          onClose={kqm.dismissInterrupted}
        />
      )}
      {mode === 'kqm' && kqm.state.type === 'error' && (
        <RunProblem
          failure={kqm.state.failure}
          teamData={teamData}
          teamOpt={teamOpt}
          setTeamOpt={setTeamOpt}
          automaticEr={teamEnergyAuto(teamOpt)}
          allowedSets={allowedSets}
          teamId={teamId}
          startedHere={kqmStartedHere}
          onRetry={startKqmRun}
          onClose={kqm.clear}
        />
      )}
      {mode === 'kqm' && kqmResult && (
        // (one run's early builds and its result: the same results, updated in place)
        <Box
          key={kqmResult.startTime ?? kqmResult.seconds}
          sx={{ ...revealSx, ...stepSurfaceSx(), p: 0 }}
        >
          <KqmResults
            onShareConstellations={() => investmentShare.current?.()}
            teamId={teamId}
            running={running}
            improving={!!kqmEarly && kqmResult === kqmEarly}
            fresh={
              (!!kqmEarly && kqmResult === kqmEarly) ||
              (kqmResult.savedAt !== undefined &&
                Date.now() - kqmResult.savedAt < FRESH_MS)
            }
            runSettings={kqmResult.runTeamOpt ?? kqmResult.teamOpt}
            setup={kqmResult.teamOpt}
            rotation={kqmResult.rotation}
            stalls={kqmResult.stalls}
            members={members}
            result={kqmResult.result}
            seconds={kqmResult.seconds}
            // (the run's: the written rotation at the KQM constellations takes its own time)
            rotationTime={
              (kqmResult.runTeamOpt ?? kqmResult.teamOpt).rotationTime ??
              rotationTime
            }
            stale={kqmBaseStale}
            now={teamOpt}
            enemy={kqmResult.enemy}
            enemyNow={enemyChanged(kqmResult.enemy) ? enemyTeam : undefined}
            applications={applications}
            onView={setKqmView}
            teamData={teamData}
            timeline={
              kqmRunning ? undefined : (
                <KqmTimeline
                  teamId={teamId}
                  members={members}
                  teamData={teamData}
                  kqm={teamOpt.kqm ?? defaultTeamOptKqm}
                  kqmBuilds={kqmRunShown?.builds}
                  kqmBuffs={kqmBuffs}
                  kqmAttacks={kqmRunAttacks}
                  kqmDamage={kqmRunShown?.after.attacks}
                  overrides={kqmRunOverrides}
                  onField={onField}
                  mainStatAssumptionLevel={teamOpt.assumeMaxMain ? 20 : 0}
                  erNeed={kqmRunErNeed}
                />
              )
            }
            onDiscard={() => {
              kqm.clear()
              rotationOpen.set(true)
            }}
            onCompareInvestments={() =>
              document
                .getElementById(`teamopt-invest-${teamId}`)
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
            actions={<VersionsButton teamId={teamId} compare />}
          />
        </Box>
      )}
      {/* the run's result, below what it was run with (the rotation) */}
      {mode === 'inventory' && !result && <TeamEquipUndo teamId={teamId} />}
      {mode === 'inventory' &&
        !result &&
        !running &&
        !!team?.savedOptimization && (
          <Box sx={{ alignSelf: 'flex-start' }}>
            <RestoreTeamBuildsButton teamId={teamId} />
          </Box>
        )}
      {mode === 'inventory' && state.type === 'error' && (
        <RunProblem
          failure={state.failure}
          teamData={teamData}
          teamOpt={teamOpt}
          setTeamOpt={setTeamOpt}
          automaticEr={teamEnergyAuto(teamOpt)}
          allowedSets={allowedSets}
          teamId={teamId}
          startedHere={startedHere}
          onRetry={() => startInventoryRun(ranSelected.current)}
          onClose={clear}
        />
      )}
      {mode === 'inventory' && result && shown && (
        <Box
          key={result.seconds + (result.teamOpt ? '' : '-')}
          id={`teamopt-results-${teamId}`}
          sx={revealSx}
        >
          <PickedTeamResults
            teamId={teamId}
            members={members}
            result={shown}
            fresh={
              result.savedAt !== undefined &&
              Date.now() - result.savedAt < FRESH_MS
            }
            seconds={result.seconds}
            refreshDps={{
              applied: !!refreshed,
              running: !!refresh.state?.running,
              error: refresh.state?.error && failureText(refresh.state.error),
              onRefresh:
                refreshInputs && !result.optionsRunning && teamBaseStale
                  ? recalculateDps
                  : undefined,
              onReset: refresh.reset,
            }}
            characterBonuses={
              characterBonusCount && !shownTeamOpt.extraBuffsOff
                ? {
                    count: characterBonusCount,
                    onShow: showExtraBuffs,
                  }
                : undefined
            }
            runTeamOpt={shownTeamOpt}
            rotationTime={shownResultTime}
            buffs={resultBuffs ?? buffs}
            onField={onField}
            gear={shownSimGear}
            // (trying other equipment)
            selected={inspected}
            onSelect={setInspected}
            onResetPicks={() => {
              setTeamPicked({ picks: {} })
              setGearComparison(undefined)
            }}
            page={teamPicked}
            onPage={setTeamPicked}
            run={result.result}
            runTime={baseResultTime}
            compared={!!gearComparison}
            inspector={(picking) =>
              inspected &&
              picked &&
              !gearComparison && (
                <Box ref={inspectorRef}>
                  <TeamOptInspector
                    key={inspected}
                    characterKey={inspected}
                    result={result.result}
                    optionsRunning={!!result.optionsRunning}
                    onRank={
                      teamBaseStale
                        ? undefined
                        : () => void rankEquipment(result)
                    }
                    session={sessionOfResult}
                    {...picking}
                    rotationTime={baseResultTime}
                    preview={refreshed}
                    weaponsChosen={!!result.teamOpt.optimizeWeapons}
                  />
                </Box>
              )
            }
            supplement={(picking) =>
              // (as the KQM tab: the best teams that change one member, and how the shown team's
              // damage splits; side by side where there is room)
              shown && (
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
                  {(!teamBaseStale &&
                    !result.result.rankingsComplete &&
                    !!result.result.optimized.length) ||
                  result.result.options ||
                  result.result.gearComparisons?.length ? (
                    <TeamOptTopBuilds
                      key={result.savedAt ?? result.seconds}
                      members={members.map((m) => m.characterKey)}
                      result={result.result}
                      picks={picking.picks}
                      shown={picking.view}
                      optionsRunning={result.optionsRunning}
                      comparison={gearComparison}
                      rotationTime={baseResultTime}
                      ranking={
                        !teamBaseStale &&
                        !result.result.rankingsComplete &&
                        result.result.optimized.length
                          ? {
                              done: result.result.rankedMembers?.length ?? 0,
                              total: result.result.optimized.length,
                              running: !!result.optionsRunning,
                              error:
                                result.optionsError &&
                                failureText(result.optionsError),
                              onStart: () => void rankEquipment(result),
                              onStop: cancel,
                              // (the inspected member not ranked yet: its Equipment rankings
                              // offer the action)
                              onShowRankings:
                                inspected &&
                                !hasPicks &&
                                !result.result.options?.[inspected]
                                  ? () =>
                                      inspectorRef.current?.scrollIntoView({
                                        behavior: window.matchMedia(
                                          '(prefers-reduced-motion: reduce)'
                                        ).matches
                                          ? 'instant'
                                          : 'smooth',
                                        block: 'start',
                                      })
                                  : undefined,
                            }
                          : undefined
                      }
                      onPick={(characterKey, next, total) => {
                        picking.total.set(total)
                        picking.onPicks(
                          characterKey && next ? { [characterKey]: next } : {}
                        )
                        startTransition(() => {
                          setGearComparison(undefined)
                          if (characterKey) setInspected(characterKey)
                        })
                      }}
                      onCompare={(next) =>
                        startTransition(() => {
                          setTeamPicked({ picks: {} })
                          setGearComparison(next)
                        })
                      }
                    />
                  ) : null}
                  <DamageShare
                    members={memberKeys}
                    evaluation={shown.after}
                    attacks={shownTeamOpt.attacks}
                    teamData={teamData}
                    rotationTime={shownResultTime}
                    conditionsKey={conditionsKey(teamId, 'team')}
                  />
                </Box>
              )
            }
            onDiscard={clear}
            teamData={teamData}
            stale={gearChanged ? 'gear' : teamBaseStale}
            notWorn={notWorn}
            enemy={resultEnemy}
            enemyNow={
              !refreshed && enemyChanged(result.enemy) ? team : undefined
            }
            applications={applications}
            cocoon={resultCocoon}
            onRunAgain={openInventoryRun}
            onCompareInvestments={() =>
              document
                .getElementById(`teamopt-invest-${teamId}`)
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
            timeline={
              <KqmTimeline
                teamId={teamId}
                members={members}
                teamData={teamData}
                gear={shownSimGear}
                kqmBuffs={resultBuffs ?? buffs}
                kqmAttacks={shownTeamOpt.attacks}
                kqmDamage={shown.after.attacks}
                overrides={shownOverrides}
                onField={onField}
                mainStatAssumptionLevel={shownTeamOpt.assumeMaxMain ? 20 : 0}
              />
            }
          />
        </Box>
      )}
      {/* compare extra 5★ pulls (constellations, signature refinements, and conditional alt rotations) */}
      {mode === 'inventory' && result && shown && !result.optionsRunning && (
        <TeamInvestment
          teamId={teamId}
          members={members}
          mode="inventory"
          setup={shownTeamOpt}
          result={shown}
          rotationTime={shownResultTime}
          anchorId={`teamopt-invest-${teamId}`}
        />
      )}
      {mode === 'kqm' && kqmResult && (
        <TeamInvestment
          teamId={teamId}
          members={members}
          mode="kqm"
          shareRef={investmentShare}
          setup={kqmResult.teamOpt}
          result={kqmResult.result}
          rotationTime={
            (kqmResult.runTeamOpt ?? kqmResult.teamOpt).rotationTime ??
            rotationTime
          }
          disabled={running || (!!kqmEarly && kqmResult === kqmEarly)}
          anchorId={`teamopt-invest-${teamId}`}
        />
      )}
      {/* what one more roll, talent level or level on each member would add */}
      {/* (not while the run's other builds are ranked: computed, and shown, once they are) */}
      {mode === 'inventory' && result && shown && !result.optionsRunning && (
        <TeamSensitivity
          teamId={teamId}
          members={members}
          // (the result's: its rotation and settings, as it was found)
          teamOpt={shownTeamOpt}
          result={shown}
          savedAt={refreshed ? undefined : result.savedAt}
          index={0}
        />
      )}
      {/* (KQM's: for its builds shown, while its result is for the rotation as it is; saved with
          the run for its own builds, not for other equipment picked; not while a run's early
          builds are shown: its worker, on top of the run's, can run the tab out of memory) */}
      {mode === 'kqm' && kqmRotation && kqmShown && !running && (
        <TeamSensitivity
          teamId={teamId}
          members={members}
          teamOpt={kqmRotation.runTeamOpt}
          result={{ kqm: kqmShown }}
          savedAt={
            kqmShown === kqmRotation.result ? kqmRotation.savedAt : undefined
          }
          index={0}
        />
      )}
      {/* (room at the page's end for the floating buttons riding above the bar, Scroll to top
          and Feedback: they cover nothing of the last panel, Team gear's last member included) */}
      {((mode === 'inventory' && !showStart) || running) && (
        <Box
          aria-hidden
          sx={{ display: { xs: 'none', sm: 'block' }, height: 96 }}
        />
      )}
      {/* last on the page: it stays pinned to the window's foot while anything above scrolls */}
      {((mode === 'inventory' && !showStart) || running) && (
        <RunBar
          teamId={teamId}
          state={state}
          status={status}
          members={members}
          attackCount={attackCount}
          optimizable={optimizable}
          poolSize={poolSize}
          ownGear={ownGear}
          calculateSelected={calculateSelected}
          onRun={openInventoryRun}
          onCancel={cancel}
          kqmState={kqm.state}
          onKqmCancel={kqm.cancel}
        />
      )}
    </Box>
  )
}

/** A team without members: they are picked first */
function EmptyTeam({ onSetup }: { onSetup: () => void }) {
  const { t } = useTranslation('page_team')
  return (
    <Box sx={{ p: { xs: 1.5, md: 2 } }}>
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 1.5,
          px: 3,
          py: { xs: 5, md: 7 },
          borderRadius: tokens.radius.panel,
          border: `1px dashed ${tokens.hairlineStrong}`,
        }}
      >
        <Box
          aria-hidden
          sx={{
            display: 'grid',
            placeItems: 'center',
            width: 48,
            height: 48,
            borderRadius: '50%',
            bgcolor: tokens.raised,
            color: 'text.secondary',
          }}
        >
          <GroupsIcon />
        </Box>
        <Typography
          component="h2"
          sx={{
            ...type.title,
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
          }}
        >
          {t('teamOpt.empty.title', 'Add the team’s members first')}
          <InfoTooltipInline
            title={t(
              'teamOpt.empty.desc',
              'Team Optimize finds artifacts for the whole team at once, for one rotation of their attacks.'
            )}
          />
        </Typography>
        <Button
          variant="contained"
          startIcon={<GroupsIcon />}
          sx={giCtaSx}
          onClick={onSetup}
        >
          {t('member.pick', 'Pick the characters')}
        </Button>
      </Box>
    </Box>
  )
}

/** How long one rotation takes, in seconds, for the DPS (empty: back to the default) */
function RotationTimeInput({
  value,
  onChange,
  disabled,
  played,
  compact,
}: {
  value: number
  onChange: (seconds: number | undefined) => void
  disabled?: boolean
  /** The time the displayed builds took to play the rotation. */
  played?: boolean
  /** A chip at the end of the rotation's line: its icon for the label, the help on hover */
  compact?: boolean
}) {
  const { t } = useTranslation('page_team')
  const [text, setText] = useState(`${value}`)
  useEffect(() => setText(`${value}`), [value])
  const commit = () => {
    const seconds = Number.parseFloat(text.replace(',', '.'))
    const next =
      Number.isFinite(seconds) && seconds > 0
        ? Math.min(seconds, 600)
        : undefined
    setText(`${next ?? defaultRotationTime}`)
    if (next !== value) onChange(next)
  }
  const info = t(
    'teamOpt.rotationTime.info',
    'How long one rotation takes, for the DPS. Saved for this team.'
  )
  const unit = (
    <Typography
      component="span"
      sx={{ ...type.label, ml: 0.25, pointerEvents: 'none' }}
    >
      s
    </Typography>
  )
  if (played) {
    const readout = (
      <Box
        component="span"
        aria-label={`${t('teamOpt.rotationTime.label', 'Rotation time')}: ${value} s`}
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          height: 28,
          px: compact ? 0.875 : 0,
          ...timeSx,
        }}
      >
        {compact && (
          <TimerOutlinedIcon
            sx={{ fontSize: 15, color: 'text.secondary', mr: 0.5 }}
          />
        )}
        {value}
        {unit}
      </Box>
    )
    const playedInfo = t(
      'teamOpt.rotationTime.playedInfo',
      'How long one rotation takes as played, for the DPS.'
    )
    return compact ? (
      <Tooltip arrow title={playedInfo} placement="top">
        {readout}
      </Tooltip>
    ) : (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <FieldLabel tip={playedInfo}>
          {t('teamOpt.rotationTime.label', 'Rotation time')}
        </FieldLabel>
        {readout}
      </Box>
    )
  }
  if (compact)
    return (
      <Tooltip arrow title={info} placement="top">
        <InputBase
          value={text}
          placeholder={`${defaultRotationTime}`}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
          inputProps={{
            inputMode: 'decimal',
            'aria-label': t('teamOpt.rotationTime.label', 'Rotation time'),
          }}
          startAdornment={
            <TimerOutlinedIcon
              sx={{ fontSize: 15, color: 'text.secondary', mr: 0.5 }}
            />
          }
          endAdornment={unit}
          sx={{
            height: 28,
            pl: 0.875,
            pr: 1,
            borderRadius: 999,
            border: '1px solid transparent',
            ...timeSx,
            ...quickSx,
            '&:hover': {
              bgcolor: alpha(giTokens.parchment, 0.05),
              borderColor: tokens.hairlineStrong,
            },
            '&.Mui-focused': {
              borderColor: tokens.gold,
              bgcolor: tokens.inset,
            },
            '&.Mui-disabled': { opacity: 0.7 },
            '& input': { width: '2.4em', textAlign: 'right', p: 0 },
          }}
        />
      </Tooltip>
    )
  return (
    <Box
      component="label"
      sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
    >
      <FieldLabel tip={info}>
        {t('teamOpt.rotationTime.label', 'Rotation time')}
      </FieldLabel>
      <InputBase
        value={text}
        placeholder={`${defaultRotationTime}`}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
        inputProps={{
          inputMode: 'decimal',
          'aria-label': t('teamOpt.rotationTime.label', 'Rotation time'),
        }}
        endAdornment={unit}
        sx={{
          height: 30,
          pl: 1,
          pr: 0.875,
          borderRadius: tokens.radius.control,
          border: `1px solid ${tokens.hairlineStrong}`,
          bgcolor: tokens.inset,
          ...timeSx,
          ...quickSx,
          '&:hover': { borderColor: alpha(giTokens.parchment, 0.3) },
          '&.Mui-focused': { borderColor: tokens.gold },
          '&.Mui-disabled': { opacity: 0.7 },
          '& input': { width: '2.5em', textAlign: 'right', p: 0 },
        }}
      />
    </Box>
  )
}

/** A rotation time's figures: bright and tabular, the unit beside them quiet */
const timeSx = {
  fontSize: 14,
  fontWeight: 650,
  color: 'text.primary',
  ...numSx,
  '& input.Mui-disabled': { WebkitTextFillColor: 'currentColor' },
} as const

/** Quiet secondary button in the Rotation header bar (matches Write rotation's 30px height) */
const copyRotationSx = {
  height: 30,
  px: 1.125,
  fontSize: 12.5,
  fontWeight: 550,
  whiteSpace: 'nowrap',
  color: 'text.secondary',
  borderColor: tokens.hairlineStrong,
  bgcolor: alpha(giTokens.parchment, 0.02),
  ...quickSx,
  ...focusSx,
  '&:hover': {
    color: 'text.primary',
    borderColor: alpha(giTokens.parchment, 0.28),
    bgcolor: alpha(giTokens.parchment, 0.055),
  },
  '& .MuiButton-startIcon': { mr: 0.5 },
  '& .MuiButton-startIcon svg': { fontSize: 15 },
} as const

/** A quieter figure of the header and its label */
const headerFigureSx = {
  display: 'inline-flex',
  alignItems: 'baseline',
  gap: 0.5,
  whiteSpace: 'nowrap',
  lineHeight: 1,
  '& > :first-of-type': {
    ...numSx,
    fontSize: 13.5,
    fontWeight: 600,
    letterSpacing: '-0.015em',
    color: alpha(giTokens.parchment, 0.78),
  },
  '& > :last-of-type': {
    fontSize: 12,
    fontWeight: 500,
    color: 'text.secondary',
    opacity: 0.85,
  },
} as const

function HeaderDot({ wideOnly }: { wideOnly?: boolean }) {
  return (
    <Box
      component="span"
      aria-hidden
      sx={{
        ...(wideOnly && { display: { xs: 'none', sm: 'inline' } }),
        color: 'text.secondary',
        opacity: 0.35,
        fontSize: 13,
        lineHeight: 1,
        userSelect: 'none',
      }}
    >
      ·
    </Box>
  )
}

/** The rotation's DPS and total damage, blended inline into the Rotation header */
function HeaderStats({
  total,
  rotationTime,
  source = 'current',
  notWorn,
  wornDps,
}: {
  total: number | undefined
  rotationTime: number
  /** Which builds the figures represent (always the active builds on screen, never stale equipped) */
  source?: 'optimized' | 'picked' | 'current'
  /** Those are not the team's own yet: they say so, with the DPS of its own (`wornDps`) beside */
  notWorn?: boolean
  wornDps?: string
}) {
  const { t } = useTranslation('page_team')
  // (the same builds' damage changing: other builds shown is not a change)
  const delta = useTransientDelta(total, source)
  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'baseline',
        flexWrap: 'wrap',
        columnGap: 1.125,
        rowGap: 0.25,
        mr: 0.5,
      }}
    >
      <Box
        component="span"
        sx={{
          display: 'inline-flex',
          alignItems: 'baseline',
          gap: 0.625,
        }}
      >
        <Typography
          component="span"
          sx={{
            ...numSx,
            fontSize: { xs: 19, sm: 21 },
            fontWeight: 700,
            letterSpacing: '-0.03em',
            lineHeight: 1,
            fontFeatureSettings: '"tnum", "ss01"',
            color: 'text.primary',
          }}
        >
          <AnimatedNumber
            value={total ?? Number.NaN}
            format={(v) => formatRateFull(v, rotationTime)}
            reserve="end"
          />
        </Typography>
        {/* the label, and in its place for a moment the change (nothing beside it moves) */}
        <Box
          component="span"
          sx={{
            display: 'inline-grid',
            alignItems: 'baseline',
            minWidth: '6ch',
            '& > *': { gridArea: '1 / 1' },
          }}
        >
          <Box
            key={`label-${delta?.id}`}
            component="span"
            sx={{
              fontSize: 12.5,
              fontWeight: 550,
              letterSpacing: '-0.005em',
              lineHeight: 1,
              color: 'text.secondary',
              whiteSpace: 'nowrap',
              ...(delta && {
                // (gone before the change shows, back once it has left)
                '@keyframes deltaLabel': {
                  '0%, 100%': { opacity: 1 },
                  '6%, 90%': { opacity: 0 },
                },
                animation: 'deltaLabel 2.4s ease both',
                [reducedMotion]: { animation: 'none' },
              }),
            }}
          >
            {!notWorn
              ? t('teamOpt.header.teamDps', 'Team DPS')
              : source === 'picked'
                ? t('teamOpt.header.pickedDps', 'DPS with your picks')
                : t('teamOpt.header.foundDps', 'DPS found')}
          </Box>
          {delta && (
            <DeltaFlash key={`flash-${delta.id}`} delta={delta.value} />
          )}
        </Box>
      </Box>
      <HeaderDot />
      <Box
        component="span"
        sx={{
          display: 'inline-flex',
          alignItems: 'baseline',
          gap: 0.5,
        }}
      >
        <Typography
          component="span"
          sx={{
            ...numSx,
            fontSize: 13.5,
            fontWeight: 600,
            letterSpacing: '-0.015em',
            lineHeight: 1,
            fontFeatureSettings: '"tnum", "ss01"',
            color: alpha(giTokens.parchment, 0.78),
          }}
        >
          <AnimatedNumber
            value={total ?? Number.NaN}
            format={(v) => formatDamage(v)}
            reserve="end"
          />
        </Typography>
        <Box
          component="span"
          sx={{
            fontSize: 12,
            fontWeight: 500,
            lineHeight: 1,
            color: 'text.secondary',
            opacity: 0.85,
            whiteSpace: 'nowrap',
          }}
        >
          {t('teamOpt.header.dmgShort', 'DMG')}
        </Box>
      </Box>
      {notWorn && wornDps && (
        <>
          {/* (on a phone it has a line of its own) */}
          <HeaderDot wideOnly />
          <Tooltip
            arrow
            title={t(
              'teamOpt.header.wornTip',
              'With the gear the team has now, as on its Team page'
            )}
          >
            <Box component="span" sx={headerFigureSx} data-worn-dps>
              <span>{wornDps}</span>
              <span>{t('teamOpt.header.teamDps', 'Team DPS')}</span>
            </Box>
          </Tooltip>
        </>
      )}
    </Box>
  )
}

/** A change of the figure beside it, shown for a moment: rises in, then fades */
function DeltaFlash({ delta }: { delta: number }) {
  const up = delta > 0
  return (
    <Box
      component="span"
      aria-hidden
      sx={(theme) => ({
        ...numSx,
        fontSize: 12.5,
        fontWeight: 650,
        lineHeight: 1,
        whiteSpace: 'nowrap',
        color: up ? theme.palette.success.light : 'text.secondary',
        '@keyframes deltaFlash': {
          '0%, 6%': { opacity: 0, transform: 'translateY(3px)' },
          '16%, 80%': { opacity: 1, transform: 'none' },
          '90%, 100%': { opacity: 0, transform: 'translateY(-2px)' },
        },
        animation: 'deltaFlash 2.4s ease both',
        [reducedMotion]: { animation: 'none', opacity: 0 },
      })}
    >
      {formatGain(delta)}
    </Box>
  )
}

/**
 * Who is on the field during the rotation's hits, unless an attack says otherwise: buffs for the
 * active character (e.g. Mitya's C1 CRIT DMG) go to them
 */
function OnFieldPicker({
  members,
  value,
  onChange,
  disabled,
}: {
  members: TeamOptMember[]
  value: CharacterKey
  onChange: (characterKey: CharacterKey) => void
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <FieldLabel
        tip={t(
          'teamOpt.onField.tip',
          'Who is on the field during the rotation’s hits, unless an attack says otherwise (open it to change it). Buffs for the active character, like Mitya’s C1 CRIT DMG, go to them, and the ones for off-field characters to the others.'
        )}
      >
        {t('teamOpt.onField.label', 'On field')}
      </FieldLabel>
      <Segmented
        size="small"
        aria-label={t('teamOpt.onField.label', 'On field')}
        value={value}
        // (the one already on the field: nothing to change)
        onChange={(characterKey) =>
          characterKey !== value && onChange(characterKey)
        }
        options={members.map((m) => ({
          value: m.characterKey,
          disabled,
          tip: <CharacterName characterKey={m.characterKey} gender={gender} />,
          label: (
            <Box
              component="span"
              sx={{
                display: 'inline-flex',
                // the others, quieter: the one on the field stands out
                opacity: m.characterKey === value ? 1 : 0.7,
                filter: m.characterKey === value ? 'none' : 'saturate(.7)',
                transition: 'opacity .12s, filter .12s',
                '@media (prefers-reduced-motion: reduce)': {
                  transition: 'none',
                },
                '*:hover > &': { opacity: 1, filter: 'none' },
              }}
            >
              <MemberAvatar characterKey={m.characterKey} size={22} />
            </Box>
          ),
        }))}
      />
    </Box>
  )
}

/** The run bar's buttons: a phone has no room for an icon beside what the run says */
const noIconOnPhoneSx = {
  '& .MuiButton-startIcon': { display: { xs: 'none', sm: 'inherit' } },
} as const

/** The page's one main action (Cancel while running), with the run's progress */
function RunBar({
  teamId,
  state,
  status,
  members,
  attackCount,
  optimizable,
  poolSize,
  ownGear,
  calculateSelected,
  onRun,
  onCancel,
  kqmState,
  onKqmCancel,
}: {
  state: TeamOptRunState
  status: TeamOptStatus
  members: TeamOptMember[]
  attackCount: number
  optimizable: TeamOptMember[]
  /** How many artifacts it chooses from (`usePoolSize`) */
  poolSize: number
  /** An imported team's members that came with builds (`teamLinkOwnGear`) */
  ownGear?: {
    switchable: CharacterKey[]
    missing: CharacterKey[]
    onOwn: CharacterKey[]
  }
  calculateSelected: boolean
  /** Opens the run's dialog (it starts the run) */
  onRun: () => void
  onCancel: () => void
  kqmState: KqmRunState
  onKqmCancel: () => void
  teamId: string
}) {
  const { t } = useTranslation('page_team')
  const barRef = useBottomBar<HTMLDivElement>()
  const kqmRunning = kqmState.type === 'running'
  const running = state.type === 'running' || kqmRunning
  const finished = useRunFinish(
    state.type === 'running',
    state.type === 'done' ? state.savedAt : undefined
  )
  const kqmFinished = useRunFinish(
    kqmRunning,
    kqmState.type === 'done' ? kqmState.savedAt : undefined
  )
  // (the header logo's ring orbits while it runs)
  useBusySignal(running)
  // (members on a TC build are kept as they are: Team optimize picks real artifacts)
  const tcCount = members.filter((m) => m.isTc).length
  // can't run at all: nothing to play, or nothing it could ever optimize
  // an imported team: on the builds it came with, or on the player's own (those they have)
  const imported = !!ownGear
  const builds =
    ownGear && (ownGear.switchable.length || ownGear.onOwn.length)
      ? ownGear.switchable.length || !ownGear.onOwn.length
        ? 'imported'
        : 'own'
      : undefined
  const blocked = !attackCount
    ? t('teamOpt.run.noAttacks', 'Add the rotation’s attacks first.')
    : tcCount === members.length && !imported && !calculateSelected
      ? t(
          'teamOpt.run.allTc',
          'Every member’s build is kept: nothing to optimize. Pick Optimize for a member in Team gear, or use KQM Theorycrafting.'
        )
      : undefined
  const ownGearNote =
    imported && tcCount === members.length
      ? t(
          'teamOpt.run.importedBuilds',
          'Runs the imported builds as they are: their damage, what raises it, the team card. My builds optimizes your own pieces.'
        )
      : imported && ownGear?.missing.length && builds === 'own'
        ? t('teamOpt.run.importedMissing', {
            defaultValue_one:
              '{{count}} member you don’t have keeps the imported build.',
            defaultValue_other:
              '{{count}} members you don’t have keep the imported build.',
            count: ownGear.missing.length,
          })
        : undefined
  // every member switched off: the button still opens Optimize team, where they are switched on
  const allOff =
    !blocked && !calculateSelected && !optimizable.length
      ? t(
          'teamOpt.run.allSwitchedOff',
          'Every member is switched off: turn members on in Optimize gear.'
        )
      : undefined

  return (
    <Box
      ref={barRef}
      sx={{
        position: 'sticky',
        bottom: { xs: 8, sm: 12 },
        zIndex: 3,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        minHeight: 56,
        pl: { xs: 1.5, sm: 2 },
        pr: 1,
        py: 1,
        borderRadius: tokens.radius.panel,
        overflow: 'hidden',
        // it floats over the page while scrolling: raised, with a shadow
        bgcolor: alpha(tokens.raised, 0.94),
        backdropFilter: 'blur(8px)',
        border: `1px solid ${tokens.hairlineStrong}`,
        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.45)',
      }}
    >
      {!!(finished ?? kqmFinished) && (
        <FinishLight key={finished ?? kqmFinished} />
      )}
      <Box
        sx={{
          flexGrow: 1,
          minWidth: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
        }}
      >
        {kqmRunning ? (
          <KqmProgress
            teamId={teamId}
            members={members.map((m) => m.characterKey)}
            startTime={kqmState.startTime}
          />
        ) : (
          <TeamRunLine
            teamId={teamId}
            state={state}
            status={status}
            finished={!!finished}
            members={members}
            optimizable={optimizable}
            poolSize={poolSize}
            blocked={!!blocked}
          >
            <Typography
              sx={{
                ...type.body,
                ...numSx,
                fontWeight: blocked || allOff ? 400 : 500,
                color: blocked || allOff ? 'text.secondary' : 'text.primary',
                fontSize: { xs: 13.5, sm: 14 },
                lineHeight: 1.35,
                // (one line; a reason it can't run may take more)
                display: '-webkit-box',
                WebkitBoxOrient: 'vertical',
                WebkitLineClamp:
                  blocked || allOff ? { xs: 4, sm: 2 } : { xs: 2, sm: 1 },
                overflow: 'hidden',
              }}
            >
              {blocked ??
                ownGearNote ??
                (calculateSelected
                  ? t(
                      'teamOpt.directStats.runNote',
                      'Uses the team’s selected builds.'
                    )
                  : undefined) ??
                allOff ??
                t('teamOpt.run.toOptimize', {
                  defaultValue: '{{count}} of {{total}} to optimize',
                  count: optimizable.length,
                  total: members.length,
                })}
            </Typography>
          </TeamRunLine>
        )}
      </Box>

      {running ? (
        <Button
          variant="outlined"
          color="inherit"
          startIcon={<CloseIcon />}
          onClick={kqmRunning ? onKqmCancel : onCancel}
          sx={{
            flexShrink: 0,
            minHeight: 36,
            ...noIconOnPhoneSx,
            ...quickSx,
            ...pressSx,
          }}
        >
          {t('teamOpt.run.cancel', 'Cancel')}
        </Button>
      ) : (
        <Button
          variant="contained"
          color="inherit"
          startIcon={<TrendingUpIcon />}
          disabled={!!blocked}
          onClick={onRun}
          sx={[
            {
              flexShrink: 0,
              minHeight: 36,
              px: { xs: 1.75, sm: 2 },
              fontWeight: 650,
              ...noIconOnPhoneSx,
            },
            !blocked && giCtaSx,
          ]}
        >
          {calculateSelected
            ? t('teamOpt.directStats.run', 'Calculate DPS')
            : t('teamOpt.run.gear', 'Optimize gear')}
        </Button>
      )}
    </Box>
  )
}

/** How many artifacts the team may use (any member, before main-stat filters) */
function usePoolSize(members: TeamOptMember[], teamOpt: TeamOpt) {
  const database = useDatabase()
  return useMemo(() => {
    const member = members[0]
    if (!member) return 0
    const anyConfig = {
      mainStatKeys: { sands: [], goblet: [], circlet: [] },
      artExclusion: [],
    } as never
    const locations = new Set(members.map((m) => m.location as string))
    return teamOptPool(
      database.arts.values,
      member,
      anyConfig,
      teamOpt,
      locations,
      new Set()
    ).length
  }, [database, members, teamOpt])
}
