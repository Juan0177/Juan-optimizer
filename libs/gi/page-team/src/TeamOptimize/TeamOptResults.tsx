import {
  useDataManagerEntries,
  useDataManagerValues,
} from '@genshin-optimizer/common/database-ui'
import { BootstrapTooltip } from '@genshin-optimizer/common/ui'
import { notEmpty } from '@genshin-optimizer/common/util'
import {
  calculateEnergyRecharge,
  isCalcEnergyWeapon,
  isFavonius,
} from '@genshin-optimizer/engine/energy'
import type {
  TeamOptResult,
  TeamOptShortfall,
} from '@genshin-optimizer/engine/optimizers/team'
import { bareGear } from '@genshin-optimizer/engine/optimizers/team'
import type {
  FightApplications,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import {
  memberCharacter,
  memberWeapon,
  teamEnergyNeeds,
} from '@genshin-optimizer/engine/team'
import { artifactAsset } from '@genshin-optimizer/gi/assets'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys, maxLevel } from '@genshin-optimizer/gi/consts'
import type {
  ICachedWeapon,
  StatFilters,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { KeyMap } from '@genshin-optimizer/gi/keymap'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import type { RunEnemy, TeamData } from '@genshin-optimizer/gi/ui'
import {
  ArtifactCardPico,
  ArtifactDetails,
  ArtifactSetName,
  ArtifactSetTooltip,
  ArtifactSlotName,
  CharacterName,
  EnemyChange,
  EnemyDefeatTime,
  EnemySummary,
  ExcludeIcon,
  GearRatingLine,
  resolveInfo,
  sameRunEnemy,
  Toast,
  WeaponDetails,
  WeaponName,
} from '@genshin-optimizer/gi/ui'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { input } from '@genshin-optimizer/gi/wr'
import BoltIcon from '@mui/icons-material/Bolt'
import CheckIcon from '@mui/icons-material/Check'
import CheckroomIcon from '@mui/icons-material/Checkroom'
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded'
import CloseIcon from '@mui/icons-material/Close'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded'
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined'
import MoreHorizRoundedIcon from '@mui/icons-material/MoreHorizRounded'
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded'
import SaveIcon from '@mui/icons-material/Save'
import TrendingDownIcon from '@mui/icons-material/TrendingDown'
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded'
import UndoIcon from '@mui/icons-material/Undo'
import ViewListRoundedIcon from '@mui/icons-material/ViewListRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Popover,
  Switch,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material'
import type { SxProps, Theme } from '@mui/material/styles'
import { visuallyHidden } from '@mui/utils'
import type { ReactNode } from 'react'
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { GearRatingProvider } from '../Benchmark/GearRatingProvider'
import { FightTimeline } from '../Enemy/FightTimeline'
import {
  changedMembers,
  defaultBuildNameFormat,
  equipChanges,
  formatSavedBuildName,
  inferBuildNameFormat,
  restoreTeamBuilds,
  saveTargets,
  saveTeamResult,
  sharedWeaponCopies,
  teamEquipUndoStatus,
  undoTeamEquip,
} from './apply'
import type { MemberGear } from './attackGroups'
import {
  BentoGrid,
  EASE,
  memberTileSx,
  TileArt,
  tileStrip,
  tileSx,
} from './bento'
import type { TeamBuff } from './buffs'
import { EquipDiffDialog } from './EquipDiffDialog'
import {
  comparisonTooltipProps,
  EquipmentComparison,
} from './EquipmentComparison'
import { excludeArts, restoreExcludedArts } from './excludedArts'
import { expandStore } from './expandStore'
import type { CocoonEvaluations } from './fightTeam'
import { fightTeamOf } from './fightTeam'
import {
  formatGain,
  formatRate,
  formatRateShort,
  formatShare,
  mainStatCaption,
} from './format'
import { LiveTotal } from './LiveTotal'
import { type Live, useNewLive } from './livePick'
import { MemberAvatar } from './MemberAvatar'
import { MemberStatsDialog } from './MemberStatsDialog'
import {
  ConsBadge,
  erPillSx,
  LevelBadge,
  memberLevel,
  NewDot,
  TagText,
  TalentBadge,
} from './memberBadges'
import { DrawnCheck, sheenOnceSx } from './motion'
import type { ResultDetailsData } from './ResultDetails'
import { useResultDetails } from './ResultDetails'
import { ResultLayoutSwitch } from './ResultLayoutSwitch'
import { ResultSheet, SheetPictureDialog } from './ResultSheet'
import { useResultView } from './resultView'
import { SaveTargetList } from './SaveTargets'
import { useSavedBuildNameFormat } from './savedBuildNameFormat'
import { TcBuildGear } from './TcBuildGear'
import { TeamCardDialog } from './TeamCardButton'
import { memberAccents, TeamShareRows } from './TeamShare'
import {
  focusSx,
  hairline,
  numSx,
  Panel,
  pieceCaptionSx,
  quickSx,
  smallLabelSx,
  tokens,
  type,
} from './ui'
import { useTeamOpt } from './useTeamOpt'
import { WeaponThumb } from './WeaponThumb'

/** What Equip or Save as builds did, in place of its button */
function AppliedStatus({ children }: { children: ReactNode }) {
  const theme = useTheme()
  return (
    <Typography
      role="status"
      sx={(theme) => ({
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0.75,
        minHeight: 36,
        px: 1,
        fontSize: 14,
        fontWeight: 600,
        color: 'success.main',
        // (a soft flash behind it as it comes)
        '&::before': {
          content: '""',
          position: 'absolute',
          inset: -6,
          borderRadius: 999,
          pointerEvents: 'none',
          background: `radial-gradient(closest-side, ${alpha(theme.palette.success.main, 0.22)}, transparent)`,
          animation: 'appliedFlash .6s ease-out both',
        },
        '@keyframes appliedFlash': {
          from: { opacity: 1, transform: 'scale(.6)' },
          to: { opacity: 0, transform: 'scale(1.15)' },
        },
        '@media (prefers-reduced-motion: reduce)': {
          '&::before': { display: 'none' },
        },
      })}
    >
      <DrawnCheck size={18} color={theme.palette.success.main} />
      {children}
    </Typography>
  )
}

/** What Team Optimize found: the rotation's damage before and after, and each member's build */
export function TeamOptResults({
  teamId,
  members,
  result,
  seconds,
  runTeamOpt,
  rotationTime,
  onCompareInvestments,
  onDiscard,
  teamData,
  stale: staleReason,
  notWorn,
  onRunAgain,
  timeline,
  enemy,
  enemyNow,
  applications,
  cocoon,
  selected,
  onSelect,
  inspector,
  picked,
  total,
  totalTime,
  onResetPicks,
  fresh,
  supplement,
  refreshDps,
  characterBonuses,
  buffs,
  onField,
  gear,
}: {
  teamId: string
  /** The team's buffs, who is on the field and the result's gear: attacks' parts are named as the rotation names them */
  buffs: readonly TeamBuff[]
  onField?: CharacterKey
  gear?: MemberGear
  refreshDps?: {
    applied: boolean
    running: boolean
    error?: string
    onRefresh?: () => void
    onReset: () => void
  }
  characterBonuses?: { count: number; onShow: () => void }
  /** Below the inspector: the top builds and how the team's damage splits */
  supplement?: ReactNode
  /** The member whose equipment is compared (`inspector`), and choosing one */
  selected?: CharacterKey
  onSelect?: (characterKey: CharacterKey | undefined) => void
  /** Its equipment inspector, under the members */
  inspector?: ReactNode
  /** `result` is the team with equipment picked in the inspector, and back to the run's */
  picked?: boolean
  /** A row just picked in the inspector: its damage, until `result` has it */
  total?: Live<number | undefined>
  /** The rotation time it is over */
  totalTime?: number
  onResetPicks?: () => void
  /** The run just finished: its result is revealed (the figure counts up, the cards come in) */
  fresh?: boolean
  /** The written rotation's element applications per second (a Stygian boss's mechanics) */
  applications?: FightApplications
  /** The builds' damage in the Moongecko's Radiant Cocoon and Disentangled (its fight) */
  cocoon?: CocoonEvaluations
  members: TeamOptMember[]
  result: TeamOptResult
  seconds: number
  /** The enemy it was found for (absent: found before this was kept) */
  enemy?: RunEnemy
  /** The team's enemy now, when it is not the same: shown after the run's */
  enemyNow?: RunEnemy
  /** The team's data now: what names the members' requirements */
  teamData: TeamData | undefined
  stale?: boolean | 'gear'
  /** The team's own DPS is another one: these are not its builds yet */
  notWorn?: boolean
  onRunAgain?: () => void
  /** The written rotation as these builds play it (its timeline), under the members */
  timeline?: ReactNode
  /** The settings the result was found with (its rotation) */
  runTeamOpt: TeamOpt
  /** How long one rotation takes (seconds): damage is then shown per second */
  rotationTime?: number
  /** Scroll to / focus the interactive Investment comparison panel */
  onCompareInvestments?: () => void
  onDiscard: () => void
}) {
  const ownTotal = useNewLive<number | undefined>(() => undefined)
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const team = useTeam(teamId)
  const stale = !!staleReason
  const [savedFormat, setSavedFormat] = useSavedBuildNameFormat()
  const [saveAnchor, setSaveAnchor] = useState<HTMLElement | null>(null)
  const [saveName, setSaveName] = useState('')
  // (the popover's choices: the members to save, and those whose build gets the result)
  const [saveMembers, setSaveMembers] = useState<CharacterKey[]>([])
  const [saveUpdate, setSaveUpdate] = useState<CharacterKey[]>([])
  const [rememberFormat, setRememberFormat] = useState(false)
  const [editingFormat, setEditingFormat] = useState(false)
  const [formatDraft, setFormatDraft] = useState(savedFormat)
  const saveGroupRef = useRef<HTMLDivElement>(null)
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null)
  const [sheetPictureOpen, setSheetPictureOpen] = useState(false)
  const accents = useMemo(
    () => memberAccents(members.map((m) => m.characterKey)),
    [members]
  )
  // (largest damage first: the first gets the large tile)
  const ordered = useMemo(
    () =>
      [...members].sort(
        (a, b) =>
          (result.after.members[b.characterKey] ?? 0) -
          (result.after.members[a.characterKey] ?? 0)
      ),
    [members, result.after.members]
  )
  const [teamCardOpen, setTeamCardOpen] = useState(false)
  const saveInputRef = useRef<HTMLInputElement>(null)
  const formatInputRef = useRef<HTMLInputElement>(null)
  const { before, after } = result
  // (once, as it appears: not again when the page re-renders it)
  const [reveal] = useState(() => !!fresh && !prefersReducedMotion())
  // the enemy the builds are for: the team's now while it takes the same damage (its preset and
  // HP too: the builds do not depend on them), else the one they were found for
  const fightEnemy = useMemo(
    () => (enemy && team && sameRunEnemy(enemy, team) ? team : enemy),
    [enemy, team]
  )
  const fight = useMemo(
    () =>
      enemy &&
      fightTeamOf({
        members: members.map((m) => m.characterKey),
        evaluation: after,
        attacks: runTeamOpt.attacks,
        teamData,
        rotationTime,
        enemyOverride: enemy.enemyOverride,
        applications,
        cocoon,
      }),
    [
      enemy,
      members,
      after,
      runTeamOpt.attacks,
      teamData,
      rotationTime,
      applications,
      cocoon,
    ]
  )
  const { gender } = useDBMeta()
  const beforeTime = result.beforeRotationTime ?? rotationTime
  const beforeRate = before.total / (beforeTime || 1)
  const afterRate = after.total / (rotationTime || 1)
  const gain = beforeRate > 0 ? afterRate / beforeRate - 1 : 0
  // recomputed with the database: an applied result has no changes left
  const changed = useMemo(
    () => changedMembers(database, teamId, result),
    [database, teamId, result, team]
  )
  // the members Equip changes (a member on a saved build too, even with the same gear)
  const toEquip = useMemo(
    () => equipChanges(database, teamId, result),
    [database, teamId, result, team]
  )
  // (what Save does per member: a build of this team's gets the result, else a new build)
  const saveTargetList = useMemo(
    () => saveTargets(database, teamId, result),
    [database, teamId, result, team]
  )
  const teamMadeTargets = saveTargetList
    .filter((target) => target.teamMade)
    .map((target) => target.characterKey)
  // (shared weapons: who keeps each one another member would need a copy of)
  const weaponCopies = useMemo(
    () => sharedWeaponCopies(database, teamId, result),
    [database, teamId, result, team]
  )
  const [confirm, setConfirm] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const discardTitleId = useId()
  const [equipped, setEquipped] = useState(false)
  const saved = team?.savedOptimization
  const usingSaved =
    !!saved &&
    !changed.length &&
    Object.keys(saved).length > 0 &&
    Object.entries(saved).every(([id, choice]) =>
      team?.loadoutData.some(
        (datum) =>
          datum?.teamCharId === id &&
          datum.buildType === 'real' &&
          datum.buildId === choice.savedBuildId
      )
    )
  const applied =
    equipped && team?.equipmentUndo && !toEquip.length
      ? 'equip'
      : usingSaved
        ? 'save'
        : undefined
  // artifacts excluded from this team's optimization (from here or the settings)
  const [liveTeamOpt, setTeamOpt] = useTeamOpt(teamId)
  const optConfigs = useDataManagerEntries(database.optConfigs)
  // Each member's ER requirement for this result's weapons (calculator or manual), plus any
  // reduction from team energy weapons and any change in live settings since the run
  const erMeta = useMemo<Partial<Record<CharacterKey, MemberErMeta>>>(() => {
    const keys = members.map((m) => m.characterKey)
    const configMap = new Map(optConfigs)
    const baseFilters: Partial<Record<CharacterKey, StatFilters>> = {}
    const resultWeapons: Partial<Record<CharacterKey, ICachedWeapon>> = {}
    for (const m of members) {
      baseFilters[m.characterKey] = m.isTc
        ? {}
        : (configMap.get(m.teamChar.optConfigId)?.statFilters ?? {})
      const found = result.weapons?.[m.characterKey]
      const w = found ? database.weapons.get(found) : memberWeapon(database, m)
      if (w) resultWeapons[m.characterKey] = w
    }
    const needs = teamEnergyNeeds(baseFilters, resultWeapons, runTeamOpt)
    const fromCalc =
      runTeamOpt.energySource === 'calculator' && !!runTeamOpt.energyCalculator
    const withoutEnergy =
      fromCalc && runTeamOpt.energyCalculator
        ? calculateEnergyRecharge(keys, runTeamOpt.energyCalculator, {}, {})
        : undefined
    const calcEnergyWeapons = fromCalc
      ? Object.values(resultWeapons)
          .map(({ key }) => key)
          .filter((key) => isFavonius(key) || isCalcEnergyWeapon(key))
      : []
    const liveNeeds =
      stale && !refreshDps?.applied
        ? teamEnergyNeeds(baseFilters, resultWeapons, liveTeamOpt)
        : undefined
    const out: Partial<Record<CharacterKey, MemberErMeta>> = {}
    for (const m of members) {
      const ck = m.characterKey
      const need = needs[ck]
      const manualEnergy = result.energy?.[ck]
      const calcBase =
        withoutEnergy && !withoutEnergy.errors.length
          ? withoutEnergy.targets[ck]
          : undefined
      const calcReduced =
        fromCalc &&
        need !== undefined &&
        calcBase !== undefined &&
        calcBase - need >= 0.1
      const liveNeed = liveNeeds?.[ck]
      out[ck] = {
        need,
        fromCalc,
        burstUnused:
          fromCalc &&
          runTeamOpt.energyCalculator?.members[ck]?.burstEvery === 0,
        ...(calcReduced
          ? {
              base: calcBase,
              relief: Math.round((calcBase - need) * 10) / 10,
              energyWeapons: calcEnergyWeapons,
            }
          : manualEnergy && need !== undefined
            ? {
                base: Math.round((need + manualEnergy.relief) * 10) / 10,
                relief: manualEnergy.relief,
                energyWeapons: manualEnergy.weaponIds
                  .map((id) => database.weapons.get(id)?.key)
                  .filter(notEmpty),
              }
            : {}),
        ...(liveNeed !== undefined &&
          (need === undefined || Math.abs(liveNeed - need) >= 0.05) && {
            liveNeed,
          }),
      }
    }
    return out
  }, [
    members,
    database,
    optConfigs,
    result.weapons,
    result.energy,
    runTeamOpt,
    stale,
    refreshDps?.applied,
    liveTeamOpt,
  ])
  const excludedArts = useMemo(
    () => new Set(liveTeamOpt.excludedArtsOff ? [] : liveTeamOpt.excludedArts),
    [liveTeamOpt.excludedArts, liveTeamOpt.excludedArtsOff]
  )
  const [lastExcluded, setLastExcluded] = useState<{
    id: string
    before: Pick<TeamOpt, 'excludedArts' | 'excludedArtsOff'>
  }>()
  const toggleExcluded = (id: string) => {
    const exclude = !excludedArts.has(id)
    setTeamOpt((o) => {
      if (exclude) excludeArts(o, [id])
      else o.excludedArts = o.excludedArts.filter((x) => x !== id)
    })
    setLastExcluded(exclude ? { id, before: liveTeamOpt } : undefined)
  }
  const noChange = !changed.length
  // (a greyed-out Equip says why: players took it for a broken button)
  const equipBlocked = stale
    ? staleReason === 'gear'
      ? t(
          'teamOpt.result.equipGearChanged',
          'Gear changed since this run. Run it again to equip the result.'
        )
      : t(
          'teamOpt.result.equipStale',
          'Settings changed since this run. Run it again to equip the result.'
        )
    : toEquip.length
      ? ''
      : noChange
        ? t(
            'teamOpt.result.equipNothing',
            'Nothing to equip: the characters already wear these builds.'
          )
        : t(
            'teamOpt.result.equipSharedWeapon',
            'Nothing to equip: the only change is a weapon another member keeps.'
          )
  // whose stats the modal shows; open, the details are computed at once if not yet
  const [statsOf, setStatsOf] = useState<CharacterKey>()
  const [detailsOpen] = useState(() => expandStore(false))
  // the tiles, or the simple sheet (the player's choice, kept); the sheet shows ER: computed at once
  const [resultView] = useResultView()
  const sheet = resultView === 'sheet'
  const compact = resultView === 'compact'
  // (compact and the sheet: the headline on one line across the row)
  const wide = sheet || compact
  useEffect(() => {
    if (sheet) detailsOpen.set(true)
  }, [sheet, detailsOpen])
  const viewStats = (characterKey: CharacterKey | undefined) => {
    if (characterKey) detailsOpen.set(true)
    setStatsOf(characterKey)
  }
  // the members' changes against their equipped builds: off by default (less to read)
  const [compare, setCompare] = useState(false)
  const details = useResultDetails(
    teamId,
    runTeamOpt,
    result,
    detailsOpen,
    applied
  )
  // a result below the current builds (until it is them): says so (even when not comparing), and why
  const belowNow = !applied && afterRate < beforeRate * (1 - 1e-4)
  const startUnmet = result.optimized.filter((ck) => !!before.unmet[ck]?.length)
  // (of the builds and settings the run started with: not once those changed)
  const currentMisses =
    belowNow && !stale
      ? startUnmet.flatMap((characterKey) =>
          (before.shortfalls?.[characterKey] ?? []).map((shortfall) => ({
            characterKey,
            shortfall,
          }))
        )
      : []
  const currentMiss = ({
    characterKey,
    shortfall,
  }: (typeof currentMisses)[number]) => (
    <ShortfallText
      shortEr
      shortfall={shortfall}
      data={teamData?.[characterKey]?.target}
    />
  )
  const discardLabel = t('teamOpt.result.discard', 'Discard')
  // the layout: in the headline's corner, under the actions when the tile is narrow
  const layoutSwitch = <ResultLayoutSwitch />

  return (
    <Panel sx={{ position: 'relative', ...(reveal && sheenOnceSx) }}>
      <Box sx={{ containerType: 'inline-size' }}>
        <BentoGrid members={members.length} accents={accents}>
          {/* the headline (the team's damage), who deals it, the actions; discard in the corner */}
          <Box
            className={wide ? 'bento-hero bento-full' : 'bento-hero'}
            sx={[
              tileSx,
              {
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                p: { xs: 2, sm: 3 },
              },
              ...(reveal ? [{ ...cardInSx, animationDelay: '60ms' }] : []),
            ]}
          >
            {/* the headline (the rotation's damage), the actions, and discard in the corner */}
            <Box
              sx={{
                display: 'grid',
                alignItems: 'start',
                columnGap: 2,
                rowGap: 2.5,
                flex: 1,
                ...(wide
                  ? {
                      // (one line over the members, the actions beside the figure)
                      gridTemplateColumns: 'minmax(0, 1fr) auto',
                      gridTemplateAreas: '"head corner" "actions actions"',
                      '@container (min-width: 1040px)': {
                        alignItems: 'center',
                        gridTemplateColumns: 'minmax(0, 1fr) auto auto',
                        gridTemplateAreas: '"head actions corner"',
                      },
                    }
                  : {
                      gridTemplateRows: 'auto auto 1fr',
                      gridTemplateColumns: 'minmax(0, 1fr) auto',
                      gridTemplateAreas:
                        '"head corner" "share share" "actions actions"',
                    }),
              }}
            >
              <Box sx={{ gridArea: 'head', minWidth: 0 }}>
                <Typography component="p" sx={smallLabelSx}>
                  {rotationTime
                    ? picked
                      ? t('teamOpt.header.pickedDps', 'DPS with your picks')
                      : notWorn || stale
                        ? t('teamOpt.header.foundDps', 'DPS found')
                        : t('teamOpt.result.dps', 'Team DPS')
                    : t('teamOpt.result.total', 'Rotation damage')}
                </Typography>
                {/* the figure, then what to know about it as pills on its row (no extra lines: the
              header keeps its height), the whole story in each pill's tooltip */}
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    columnGap: 1.5,
                    rowGap: 0.75,
                    mt: 1,
                  }}
                >
                  <Typography
                    component="p"
                    sx={{
                      ...numSx,
                      fontSize: wide ? { xs: 30, sm: 34 } : { xs: 36, sm: 46 },
                      fontWeight: 700,
                      letterSpacing: '-0.045em',
                      lineHeight: 1,
                      fontFeatureSettings: '"tnum", "ss01"',
                    }}
                  >
                    <LiveTotal
                      live={total ?? ownTotal}
                      liveTime={totalTime}
                      value={after.total}
                      rotationTime={rotationTime}
                      from={reveal ? 0 : undefined}
                      duration={reveal ? 900 : 420}
                      reserve="start"
                    />
                  </Typography>
                  {compare && (
                    <HeadPill
                      tone={gain > 0.0005 ? 'success' : 'neutral'}
                      tip={t('teamOpt.result.from', {
                        defaultValue: 'from {{value}}',
                        value: formatRate(before.total, beforeTime, true),
                      })}
                    >
                      {formatGain(gain)}
                    </HeadPill>
                  )}
                  {stale && (
                    <HeadPill
                      tone="neutral"
                      icon={<HistoryRoundedIcon />}
                      tip={
                        staleReason === 'gear'
                          ? t(
                              'teamOpt.result.gearChangedTip',
                              'Gear changed since this run. Run it again to use what you have now.'
                            )
                          : refreshDps?.applied
                            ? t(
                                'teamOpt.result.earlierSearchTip',
                                'The gear search used earlier settings.'
                              )
                            : t(
                                'teamOpt.result.stale',
                                'Found with an earlier rotation or settings: what changed since is not in it.'
                              )
                      }
                      action={
                        onRunAgain && {
                          label: t('teamOpt.result.runAgain', 'Run again'),
                          onClick: onRunAgain,
                        }
                      }
                    >
                      {staleReason === 'gear'
                        ? t('teamOpt.result.gearChanged', 'Gear changed')
                        : refreshDps?.applied
                          ? t(
                              'teamOpt.result.earlierSearch',
                              'Earlier optimization'
                            )
                          : t('teamOpt.result.staleShort', 'Earlier settings')}
                    </HeadPill>
                  )}
                  {result.finalCheckLimited && (
                    <HeadPill
                      tone="warning"
                      tip={t(
                        'teamOpt.result.moveLimitTip',
                        'The final check reached its move limit with another artifact upgrade available.'
                      )}
                    >
                      {t('teamOpt.result.moveLimit', 'Upgrade limit reached')}
                    </HeadPill>
                  )}
                  {refreshDps?.applied && (
                    <HeadPill
                      tone="neutral"
                      tip={t(
                        'teamOpt.result.refreshedTip',
                        'Damage uses current settings and the gear shown. Equipment rankings use the original run.'
                      )}
                      action={{
                        label: t(
                          'teamOpt.result.originalDps',
                          'Show original DPS'
                        ),
                        onClick: refreshDps.onReset,
                      }}
                    >
                      {t('teamOpt.result.refreshed', 'Current settings')}
                    </HeadPill>
                  )}
                  {belowNow && (
                    <HeadPill
                      tone="warning"
                      icon={<TrendingDownIcon />}
                      tip={
                        <>
                          {t('teamOpt.result.belowNow', {
                            defaultValue:
                              'Below your current builds ({{value}})',
                            value: formatRate(before.total, beforeTime, true),
                          })}
                          {!!startUnmet.length && (
                            <>
                              {': '}
                              <Names keys={startUnmet} gender={gender} />{' '}
                              {t('teamOpt.result.belowNowUnmet', {
                                count: startUnmet.length,
                                defaultValue:
                                  'can’t keep their current build: it misses their requirements (e.g. Min ER)',
                              })}
                            </>
                          )}
                          {!!result.startBreaksSetRules?.length && (
                            <>
                              {startUnmet.length ? '; ' : ': '}
                              <Names
                                keys={result.startBreaksSetRules}
                                gender={gender}
                              />{' '}
                              {t('teamOpt.result.belowNowSets', {
                                count: result.startBreaksSetRules.length,
                                defaultValue:
                                  'can’t keep their current build: it breaks their allowed sets (Requirements → Artifact sets)',
                              })}
                            </>
                          )}
                          {!!result.startUntickedWeapons?.length && (
                            <>
                              {startUnmet.length ||
                              result.startBreaksSetRules?.length
                                ? '; '
                                : ': '}
                              <Names
                                keys={result.startUntickedWeapons}
                                gender={gender}
                              />{' '}
                              {t('teamOpt.result.belowNowWeapons', {
                                count: result.startUntickedWeapons.length,
                                defaultValue:
                                  'can’t keep their current weapon: it isn’t ticked in Weapons to choose from',
                              })}
                            </>
                          )}
                          {currentMisses.length > 1 && (
                            <Box sx={{ mt: 0.75 }}>
                              {currentMisses.map((miss) => (
                                <Box
                                  key={`${miss.characterKey} ${miss.shortfall.path}`}
                                >
                                  <Names
                                    keys={[miss.characterKey]}
                                    gender={gender}
                                  />{' '}
                                  {currentMiss(miss)}
                                </Box>
                              ))}
                            </Box>
                          )}
                          {runTeamOpt.energySource === 'calculator' &&
                            currentMisses.some(({ shortfall }) =>
                              isErShortfall(shortfall)
                            ) && (
                              <Box sx={{ mt: 0.75 }}>
                                {t(
                                  'teamOpt.result.currentMissesErTip',
                                  'With less ER than it needs, a Burst is not ready when the rotation uses it, and the DPS of the current builds does not count that wait. To allow less ER, set ER to Manual in Optimize gear.'
                                )}
                              </Box>
                            )}
                        </>
                      }
                    >
                      {currentMisses.length ? (
                        <span>
                          {t('teamOpt.result.currentMisses', {
                            defaultValue: 'Current builds {{value}}',
                            value: formatRate(before.total, beforeTime, true),
                          })}
                          {' · '}
                          <CharacterName
                            characterKey={currentMisses[0].characterKey}
                            gender={gender}
                          />{' '}
                          {currentMiss(currentMisses[0])}
                          {currentMisses.length > 1 &&
                            ` +${currentMisses.length - 1}`}
                        </span>
                      ) : (
                        t('teamOpt.result.belowNowShort', {
                          defaultValue: 'Below current · {{value}}',
                          value: formatRate(before.total, beforeTime, true),
                        })
                      )}
                    </HeadPill>
                  )}
                  {picked && onResetPicks && (
                    <HeadPill
                      tone="accent"
                      tip={t(
                        'teamOpt.inspect.showingPicks',
                        'With the equipment you picked'
                      )}
                      action={{
                        label: t('teamOpt.inspect.reset', 'Reset'),
                        onClick: onResetPicks,
                      }}
                    >
                      {t('teamOpt.inspect.picksShort', 'Your picks')}
                    </HeadPill>
                  )}
                  {noChange && !applied && (
                    <HeadPill
                      tone="success"
                      icon={<CheckIcon />}
                      tip={
                        result.optimized.length
                          ? t(
                              'teamOpt.result.noChange',
                              'The current builds are already the best ones found for this rotation.'
                            )
                          : t(
                              'teamOpt.result.asItIs',
                              'Run as it is: no build was searched.'
                            )
                      }
                    >
                      {result.optimized.length
                        ? t('teamOpt.result.noChangeShort', 'Already the best')
                        : t('teamOpt.result.asItIsShort', 'Run as it is')}
                    </HeadPill>
                  )}
                  <EquipUndoPill teamId={teamId} />
                </Box>
                {/* one quiet line: how it was found, and the enemy it is for */}
                <Typography
                  component="div"
                  sx={{
                    ...type.label,
                    ...numSx,
                    fontWeight: 400,
                    mt: 1,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    columnGap: 0.75,
                  }}
                >
                  <span>
                    {t('teamOpt.result.meta', {
                      defaultValue: 'Found in {{seconds}} s',
                      seconds:
                        seconds < 10 ? seconds.toFixed(1) : Math.round(seconds),
                    })}
                  </span>
                  {runTeamOpt.assumeMaxMain && (
                    <>
                      <Box component="span" aria-hidden sx={{ opacity: 0.5 }}>
                        ·
                      </Box>
                      <span>
                        {t('teamOpt.pool.mainStats20', 'Main stats at +20')}
                      </span>
                    </>
                  )}
                  {enemy && (
                    <>
                      <Box component="span" aria-hidden sx={{ opacity: 0.5 }}>
                        ·
                      </Box>
                      <span>{t('teamOpt.result.enemy', 'Enemy')}</span>
                      <EnemySummary enemy={enemy} />
                      {fightEnemy && (
                        <EnemyDefeatTime enemy={fightEnemy} team={fight} />
                      )}
                      {enemyNow && <EnemyChange was={enemy} now={enemyNow} />}
                    </>
                  )}
                  {refreshDps?.onRefresh && !refreshDps.applied && (
                    <>
                      <Box component="span" aria-hidden sx={{ opacity: 0.5 }}>
                        ·
                      </Box>
                      <Tooltip
                        arrow
                        title={t(
                          'teamOpt.result.recalculateTip',
                          'Calculate damage for the gear shown using current talents, passives, and buffs.'
                        )}
                      >
                        <span>
                          <ButtonBase
                            onClick={refreshDps.onRefresh}
                            disabled={refreshDps.running}
                            sx={metaLinkSx}
                          >
                            <RefreshRoundedIcon />
                            {refreshDps.running
                              ? t(
                                  'teamOpt.result.recalculating',
                                  'Recalculating…'
                                )
                              : t(
                                  'teamOpt.result.recalculateShort',
                                  'Recalculate'
                                )}
                          </ButtonBase>
                        </span>
                      </Tooltip>
                    </>
                  )}
                  {characterBonuses && (
                    <>
                      <Box component="span" aria-hidden sx={{ opacity: 0.5 }}>
                        ·
                      </Box>
                      <ButtonBase
                        onClick={characterBonuses.onShow}
                        sx={metaLinkSx}
                      >
                        {t('teamOpt.result.characterBonuses', {
                          defaultValue: 'Character bonus stats ({{count}})',
                          count: characterBonuses.count,
                        })}
                      </ButtonBase>
                    </>
                  )}
                </Typography>
                {refreshDps?.error && (
                  <Typography
                    role="alert"
                    variant="caption"
                    color="error.main"
                    sx={{ display: 'block', mt: 0.5 }}
                  >
                    {refreshDps.error}
                  </Typography>
                )}
              </Box>

              {!wide && (
                <Box sx={{ gridArea: 'share', minWidth: 0 }}>
                  <TeamShareRows
                    members={members.map((m) => m.characterKey)}
                    damage={result.after.members}
                    total={result.after.total}
                    accents={accents}
                  />
                </Box>
              )}

              <Box
                sx={{
                  gridArea: 'actions',
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  columnGap: 1.5,
                  rowGap: 1.25,
                  alignSelf: 'end',
                  // (one line: on the figure's line, the switch first, a line between it and the
                  // buttons)
                  ...(wide && {
                    '@container (min-width: 1040px)': {
                      alignSelf: 'center',
                      justifyContent: 'flex-end',
                      '& > .compare-switch': {
                        order: 0,
                        ml: 0,
                        pr: 1.5,
                        mr: 0.25,
                        borderRight: hairline,
                      },
                    },
                  }),
                }}
              >
                <Box
                  sx={{
                    order: 9,
                    '@container (min-width: 640px)': { display: 'none' },
                  }}
                >
                  {layoutSwitch}
                </Box>
                <FormControlLabel
                  className="compare-switch"
                  sx={{
                    m: 0,
                    gap: 0.5,
                    minHeight: 36,
                    order: 2,
                    ml: { sm: 'auto' },
                    '& .MuiSwitch-root': { ml: -0.75 },
                    '&:hover .MuiTypography-root': { color: 'text.primary' },
                  }}
                  control={
                    <Switch
                      size="small"
                      checked={compare}
                      onChange={() => setCompare((c) => !c)}
                    />
                  }
                  label={
                    <Typography
                      component="span"
                      sx={{
                        fontSize: 13,
                        fontWeight: 550,
                        color: compare ? 'text.primary' : 'text.secondary',
                        ...quickSx,
                      }}
                    >
                      {members.every(
                        (m) => m.loadoutDatum.buildType === 'equipped'
                      )
                        ? t('teamOpt.result.compare', 'Compare with equipped')
                        : t(
                            'teamOpt.result.compareCurrent',
                            'Compare with current builds'
                          )}
                    </Typography>
                  }
                />
                {/* on phones: one row while they fit, the buttons sharing it (their icons dropped) */}
                <Box
                  sx={{
                    display: 'flex',
                    flexWrap: { xs: 'wrap', sm: 'nowrap' },
                    alignItems: 'center',
                    gap: 0.875,
                    order: 1,
                    flex: { xs: '1 1 100%', sm: '0 0 auto' },
                    '& > *': { flex: { xs: '1 1 auto', sm: '0 0 auto' } },
                    '& .MuiButton-root': {
                      minHeight: 34,
                      fontSize: 13,
                      fontWeight: 600,
                      borderRadius: tokens.radius.control,
                      whiteSpace: 'nowrap',
                      px: { xs: 1.25, sm: 1.75 },
                    },
                    '& .MuiButton-outlinedInherit': {
                      borderColor: tokens.hairlineStrong,
                      '&:hover': {
                        borderColor: alpha(giTokens.parchment, 0.28),
                        bgcolor: alpha(giTokens.parchment, 0.06),
                      },
                    },
                    // (the tooltip's wrapper takes the room; its button fills it)
                    '& > span > .MuiButton-root': { width: '100%' },
                    '& .MuiButton-startIcon': {
                      display: { xs: 'none', sm: 'inherit' },
                    },
                  }}
                >
                  {applied === 'equip' ? (
                    <AppliedStatus>
                      {t('teamOpt.result.equipped', 'Equipped')}
                    </AppliedStatus>
                  ) : (
                    <>
                      <Tooltip arrow describeChild title={equipBlocked}>
                        <span>
                          <Button
                            variant="outlined"
                            color="inherit"
                            startIcon={<CheckroomIcon />}
                            disabled={!!equipBlocked}
                            aria-haspopup="dialog"
                            onClick={() => setConfirm(true)}
                          >
                            {t('teamOpt.result.equip', 'Equip')}
                          </Button>
                        </span>
                      </Tooltip>
                      {applied === 'save' ? (
                        <>
                          <AppliedStatus>
                            {t(
                              'teamOpt.result.usingSaved',
                              'Using saved builds'
                            )}
                          </AppliedStatus>
                          <RestoreTeamBuildsButton teamId={teamId} />
                        </>
                      ) : (
                        <Box
                          ref={saveGroupRef}
                          sx={{
                            display: 'inline-flex',
                            alignItems: 'stretch',
                            minHeight: 36,
                            borderRadius: tokens.radius.control,
                            overflow: 'hidden',
                            bgcolor: giTokens.parchment,
                            color: giTokens.ink,
                            transition: `background-color .15s, transform .15s ${EASE}`,
                            '&:active': { transform: 'scale(.98)' },
                            opacity: noChange || stale ? 0.45 : 1,
                            ...(!noChange &&
                              !stale && {
                                '&:hover': { bgcolor: '#fbf8f2' },
                              }),
                            '& > span': { display: 'inline-flex' },
                            '& > span:first-of-type': { flex: 1 },
                            '& .MuiButton-root.save-split-main, & .MuiButton-root.save-split-caret':
                              {
                                minHeight: 36,
                                height: '100%',
                                border: 'none',
                                borderRadius: 0,
                                color: `${giTokens.ink} !important`,
                                '&:hover': {
                                  bgcolor: alpha(giTokens.ink, 0.08),
                                },
                                '&.Mui-disabled': {
                                  color: `${giTokens.ink} !important`,
                                },
                              },
                            '& .MuiButton-root.save-split-main': {
                              flex: 1,
                              pl: { xs: 1.125, sm: 1.5 },
                              pr: { xs: 1, sm: 1.25 },
                            },
                            '& .MuiButton-root.save-split-caret': {
                              minWidth: 30,
                              px: 0.625,
                            },
                          }}
                        >
                          <Tooltip
                            arrow
                            describeChild
                            title={
                              teamMadeTargets.length
                                ? t('teamOpt.result.saveUpdateAsHint', {
                                    defaultValue:
                                      'Updates the builds this team saved before ({{count}}) and saves the rest as “{{name}}”. Nothing moves between characters.',
                                    count: teamMadeTargets.length,
                                    name: formatSavedBuildName(
                                      savedFormat,
                                      team?.name ?? ''
                                    ),
                                  })
                                : t('teamOpt.result.saveAsHint', {
                                    defaultValue:
                                      'Save as “{{name}}” for each changed member. Nothing moves between characters.',
                                    name: formatSavedBuildName(
                                      savedFormat,
                                      team?.name ?? ''
                                    ),
                                  })
                            }
                          >
                            <span>
                              <Button
                                className="save-split-main"
                                aria-label={t(
                                  'teamOpt.result.saveAndUse',
                                  'Save and use on this team'
                                )}
                                variant="text"
                                color="inherit"
                                startIcon={<SaveIcon />}
                                disabled={noChange || stale}
                                onClick={() => {
                                  saveTeamResult(
                                    database,
                                    teamId,
                                    result,
                                    formatSavedBuildName(
                                      savedFormat,
                                      team?.name ?? ''
                                    ),
                                    { update: teamMadeTargets }
                                  )
                                }}
                              >
                                {t(
                                  'teamOpt.result.saveAndUseShort',
                                  'Save and use'
                                )}
                              </Button>
                            </span>
                          </Tooltip>
                          <Box
                            aria-hidden
                            sx={{
                              width: '1px',
                              my: '7px',
                              bgcolor: alpha(giTokens.ink, 0.22),
                              flexShrink: 0,
                            }}
                          />
                          <Tooltip
                            arrow
                            title={t(
                              'teamOpt.result.customizeSaveName',
                              'Customize build name or default format'
                            )}
                          >
                            <span>
                              <Button
                                className="save-split-caret"
                                variant="text"
                                color="inherit"
                                disabled={noChange || stale}
                                aria-label={t(
                                  'teamOpt.result.customizeSaveName',
                                  'Customize build name or default format'
                                )}
                                aria-haspopup="dialog"
                                aria-expanded={!!saveAnchor}
                                onClick={(e) => {
                                  setSaveMembers(
                                    saveTargetList.map(
                                      (target) => target.characterKey
                                    )
                                  )
                                  setSaveUpdate(teamMadeTargets)
                                  setSaveName(
                                    formatSavedBuildName(
                                      savedFormat,
                                      team?.name ?? ''
                                    )
                                  )
                                  setRememberFormat(false)
                                  setEditingFormat(false)
                                  setFormatDraft(savedFormat)
                                  setSaveAnchor(
                                    saveGroupRef.current ?? e.currentTarget
                                  )
                                }}
                                sx={{
                                  color: saveAnchor
                                    ? giTokens.goldLight
                                    : 'text.secondary',
                                  '&:hover': { color: 'text.primary' },
                                }}
                              >
                                <ExpandMoreIcon
                                  sx={{
                                    fontSize: 17,
                                    transform: saveAnchor
                                      ? 'rotate(180deg)'
                                      : 'none',
                                    transition: 'transform 140ms ease',
                                  }}
                                />
                              </Button>
                            </span>
                          </Tooltip>
                        </Box>
                      )}
                      <Popover
                        open={!!saveAnchor}
                        anchorEl={saveAnchor}
                        onClose={() => setSaveAnchor(null)}
                        anchorOrigin={{
                          vertical: 'bottom',
                          horizontal: 'right',
                        }}
                        transformOrigin={{
                          vertical: 'top',
                          horizontal: 'right',
                        }}
                        TransitionProps={{
                          onEntered: () => {
                            const el = saveInputRef.current
                            if (el) {
                              el.focus()
                              const end = el.value.length
                              el.setSelectionRange(end, end)
                            }
                          },
                        }}
                        slotProps={{
                          paper: {
                            sx: {
                              mt: 0.75,
                              p: 2,
                              width: 368,
                              maxWidth: 'calc(100vw - 24px)',
                              borderRadius: tokens.radius.inset,
                              bgcolor: tokens.raised,
                              border: `1px solid ${tokens.hairlineStrong}`,
                              boxShadow: '0 16px 40px rgba(0, 0, 0, 0.55)',
                            },
                          },
                        }}
                      >
                        {(() => {
                          const teamName = team?.name?.trim() ?? ''
                          const defaultExpanded = formatSavedBuildName(
                            savedFormat,
                            teamName
                          )
                          const trimmedName = saveName.trim()
                          const nameChanged =
                            !!trimmedName && trimmedName !== defaultExpanded
                          const inferredFormat = inferBuildNameFormat(
                            trimmedName,
                            teamName
                          )
                          const applyFormatDraft = (next: string) => {
                            setFormatDraft(next)
                            setSaveName(formatSavedBuildName(next, teamName))
                          }
                          const commitFormat = () => {
                            const clean =
                              formatDraft.trim() || defaultBuildNameFormat()
                            setSavedFormat(clean)
                            setFormatDraft(clean)
                            setSaveName(formatSavedBuildName(clean, teamName))
                            setRememberFormat(false)
                            setEditingFormat(false)
                          }
                          return (
                            <Box
                              component="form"
                              onSubmit={(e) => {
                                e.preventDefault()
                                if (!trimmedName) return
                                if (editingFormat) {
                                  const clean =
                                    formatDraft.trim() ||
                                    defaultBuildNameFormat()
                                  setSavedFormat(clean)
                                } else if (rememberFormat && nameChanged) {
                                  setSavedFormat(inferredFormat)
                                }
                                if (!saveMembers.length) return
                                saveTeamResult(
                                  database,
                                  teamId,
                                  result,
                                  trimmedName,
                                  { members: saveMembers, update: saveUpdate }
                                )
                                setSaveAnchor(null)
                              }}
                              sx={{ display: 'grid', gap: 1.5 }}
                            >
                              <Box>
                                <Typography
                                  sx={{ ...type.title, fontSize: 14.5 }}
                                >
                                  {t(
                                    'teamOpt.result.saveTitle',
                                    'Save builds for team'
                                  )}
                                </Typography>
                                <Typography
                                  sx={{
                                    ...type.label,
                                    mt: 0.375,
                                    lineHeight: 1.4,
                                  }}
                                >
                                  {(() => {
                                    const updates = saveTargetList.filter(
                                      (target) =>
                                        target.updatable &&
                                        saveMembers.includes(
                                          target.characterKey
                                        ) &&
                                        saveUpdate.includes(target.characterKey)
                                    ).length
                                    const news = saveMembers.length - updates
                                    if (!saveMembers.length)
                                      return t(
                                        'teamOpt.result.saveNone',
                                        'Tick the members to save.'
                                      )
                                    if (updates && !news)
                                      return t(
                                        'teamOpt.result.saveUpdateOnly',
                                        {
                                          defaultValue_one:
                                            'Updates {{count}} build of this team. Equipped gear is untouched.',
                                          defaultValue_other:
                                            'Updates {{count}} builds of this team. Equipped gear is untouched.',
                                          count: updates,
                                        }
                                      )
                                    return updates
                                      ? t('teamOpt.result.saveUpdateHint', {
                                          defaultValue_one:
                                            'Updates {{updates}} and creates {{count}} new build used by this team. Equipped gear is untouched.',
                                          defaultValue_other:
                                            'Updates {{updates}} and creates {{count}} new builds used by this team. Equipped gear is untouched.',
                                          updates,
                                          count: news,
                                        })
                                      : t('teamOpt.result.saveCountHint', {
                                          count: news,
                                          defaultValue:
                                            'Creates {{count}} new builds used by this team. Equipped gear is untouched.',
                                        })
                                  })()}
                                </Typography>
                              </Box>
                              {saveTargetList.length > 0 && (
                                <SaveTargetList
                                  targets={saveTargetList}
                                  members={saveMembers}
                                  update={saveUpdate}
                                  onMembers={setSaveMembers}
                                  onUpdate={setSaveUpdate}
                                />
                              )}

                              <TextField
                                autoFocus
                                inputRef={saveInputRef}
                                size="small"
                                fullWidth
                                label={t(
                                  'teamOpt.result.buildNameLabel',
                                  'Build name'
                                )}
                                value={saveName}
                                onChange={(e) => setSaveName(e.target.value)}
                                InputProps={{
                                  endAdornment: saveName ? (
                                    <InputAdornment position="end">
                                      <IconButton
                                        size="small"
                                        aria-label={t(
                                          'teamOpt.result.clearName',
                                          'Clear build name'
                                        )}
                                        onClick={() => {
                                          setSaveName('')
                                          saveInputRef.current?.focus()
                                        }}
                                        sx={{
                                          p: 0.25,
                                          color: 'text.secondary',
                                          '&:hover': { color: 'text.primary' },
                                        }}
                                      >
                                        <CloseIcon sx={{ fontSize: 15 }} />
                                      </IconButton>
                                    </InputAdornment>
                                  ) : undefined,
                                }}
                                sx={{
                                  '& .MuiOutlinedInput-root': {
                                    bgcolor: tokens.inset,
                                    borderRadius: tokens.radius.control,
                                    '&.Mui-focused .MuiOutlinedInput-notchedOutline':
                                      {
                                        borderColor: alpha(tokens.gold, 0.7),
                                      },
                                  },
                                  '& .MuiInputLabel-root.Mui-focused': {
                                    color: giTokens.goldLight,
                                  },
                                }}
                              />

                              {nameChanged && !editingFormat && (
                                <FormControlLabel
                                  control={
                                    <Checkbox
                                      size="small"
                                      checked={rememberFormat}
                                      onChange={(_, checked) =>
                                        setRememberFormat(checked)
                                      }
                                      sx={{
                                        py: 0.25,
                                        color: 'text.secondary',
                                        '&.Mui-checked': { color: tokens.gold },
                                      }}
                                    />
                                  }
                                  label={
                                    <Box sx={{ lineHeight: 1.3 }}>
                                      <Typography
                                        sx={{
                                          fontSize: 12.5,
                                          color: 'text.primary',
                                        }}
                                      >
                                        {t(
                                          'teamOpt.result.rememberFormat',
                                          'Save as default format for future saves'
                                        )}
                                      </Typography>
                                      <Typography
                                        sx={{
                                          fontSize: 11.5,
                                          color: 'text.secondary',
                                          fontFamily: 'monospace',
                                        }}
                                      >
                                        {inferredFormat}
                                      </Typography>
                                    </Box>
                                  }
                                  sx={{
                                    m: 0,
                                    alignItems: 'flex-start',
                                  }}
                                />
                              )}

                              <Divider sx={{ borderColor: tokens.hairline }} />

                              {editingFormat ? (
                                <Box sx={{ display: 'grid', gap: 1 }}>
                                  <TextField
                                    inputRef={formatInputRef}
                                    size="small"
                                    fullWidth
                                    label={t(
                                      'teamOpt.result.defaultFormatLabel',
                                      'Default name format'
                                    )}
                                    placeholder={defaultBuildNameFormat()}
                                    value={formatDraft}
                                    onChange={(e) =>
                                      applyFormatDraft(e.target.value)
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault()
                                        commitFormat()
                                      }
                                    }}
                                    helperText={t(
                                      'teamOpt.result.defaultFormatHelp',
                                      'Use {team} to insert the current team’s name.'
                                    )}
                                    FormHelperTextProps={{
                                      sx: { mx: 0, mt: 0.5, fontSize: 11.5 },
                                    }}
                                    sx={{
                                      '& .MuiOutlinedInput-root': {
                                        bgcolor: tokens.inset,
                                        borderRadius: tokens.radius.control,
                                        fontFamily: 'monospace',
                                        fontSize: 12.5,
                                        '&.Mui-focused .MuiOutlinedInput-notchedOutline':
                                          {
                                            borderColor: alpha(
                                              tokens.gold,
                                              0.7
                                            ),
                                          },
                                      },
                                      '& .MuiInputLabel-root.Mui-focused': {
                                        color: giTokens.goldLight,
                                      },
                                    }}
                                  />
                                  <Box
                                    sx={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 0.75,
                                      flexWrap: 'wrap',
                                    }}
                                  >
                                    <ButtonBase
                                      onClick={() => {
                                        const next = formatDraft.includes(
                                          '{team}'
                                        )
                                          ? formatDraft
                                          : formatDraft
                                            ? `{team} ${formatDraft}`
                                            : '{team}'
                                        applyFormatDraft(next)
                                        formatInputRef.current?.focus()
                                      }}
                                      sx={{
                                        px: 0.875,
                                        py: 0.25,
                                        borderRadius: 999,
                                        fontSize: 11.5,
                                        fontFamily: 'monospace',
                                        fontWeight: 600,
                                        color: giTokens.goldLight,
                                        bgcolor: alpha(tokens.gold, 0.12),
                                        border: `1px solid ${alpha(tokens.gold, 0.3)}`,
                                        ...quickSx,
                                        '&:hover': {
                                          bgcolor: alpha(tokens.gold, 0.2),
                                        },
                                      }}
                                    >
                                      + {'{team}'}
                                    </ButtonBase>
                                    {formatDraft.trim() !==
                                      defaultBuildNameFormat() && (
                                      <Button
                                        size="small"
                                        color="inherit"
                                        onClick={() =>
                                          applyFormatDraft(
                                            defaultBuildNameFormat()
                                          )
                                        }
                                        sx={{
                                          textTransform: 'none',
                                          fontSize: 12,
                                          minWidth: 0,
                                          px: 0.75,
                                          color: 'text.secondary',
                                        }}
                                      >
                                        {t(
                                          'teamOpt.result.resetFormat',
                                          'Reset'
                                        )}
                                      </Button>
                                    )}
                                    <Box sx={{ flex: 1 }} />
                                    <Button
                                      size="small"
                                      color="inherit"
                                      onClick={commitFormat}
                                      sx={{
                                        textTransform: 'none',
                                        fontSize: 12,
                                        minWidth: 0,
                                        px: 1,
                                        color: giTokens.goldLight,
                                      }}
                                    >
                                      {t('teamOpt.invest.done', 'Done')}
                                    </Button>
                                  </Box>
                                </Box>
                              ) : (
                                <Box
                                  sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 1,
                                  }}
                                >
                                  <Typography
                                    noWrap
                                    title={savedFormat}
                                    sx={{
                                      fontSize: 12,
                                      color: 'text.secondary',
                                      minWidth: 0,
                                    }}
                                  >
                                    {t(
                                      'teamOpt.result.formatPrefix',
                                      'Format:'
                                    )}{' '}
                                    <Box
                                      component="span"
                                      sx={{
                                        fontFamily: 'monospace',
                                        color: 'text.primary',
                                      }}
                                    >
                                      {savedFormat}
                                    </Box>
                                  </Typography>
                                  <Button
                                    size="small"
                                    color="inherit"
                                    onClick={() => {
                                      setFormatDraft(savedFormat)
                                      setEditingFormat(true)
                                      requestAnimationFrame(() =>
                                        formatInputRef.current?.focus()
                                      )
                                    }}
                                    sx={{
                                      textTransform: 'none',
                                      fontSize: 12,
                                      minWidth: 0,
                                      px: 0.75,
                                      py: 0.125,
                                      flexShrink: 0,
                                      color: giTokens.goldLight,
                                    }}
                                  >
                                    {t(
                                      'teamOpt.result.editFormat',
                                      'Edit format'
                                    )}
                                  </Button>
                                </Box>
                              )}

                              <Box
                                sx={{
                                  display: 'flex',
                                  justifyContent: 'flex-end',
                                  gap: 1,
                                }}
                              >
                                <Button
                                  size="small"
                                  color="inherit"
                                  onClick={() => setSaveAnchor(null)}
                                  sx={{
                                    textTransform: 'none',
                                    color: 'text.secondary',
                                  }}
                                >
                                  {t('teamOpt.runDialog.cancel', 'Cancel')}
                                </Button>
                                <Button
                                  type="submit"
                                  size="small"
                                  variant="contained"
                                  disabled={!trimmedName || !saveMembers.length}
                                  startIcon={<SaveIcon sx={{ fontSize: 16 }} />}
                                  sx={{
                                    ...giCtaSx,
                                    px: 1.75,
                                    textTransform: 'none',
                                    borderRadius: tokens.radius.control,
                                  }}
                                >
                                  {t('teamOpt.result.saveConfirm', 'Save')}
                                </Button>
                              </Box>
                            </Box>
                          )
                        })()}
                      </Popover>
                    </>
                  )}
                  <Menu
                    anchorEl={moreAnchor}
                    open={!!moreAnchor}
                    onClose={() => setMoreAnchor(null)}
                    anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                    transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                    slotProps={{
                      paper: {
                        sx: {
                          mt: 0.75,
                          minWidth: 220,
                          borderRadius: tokens.radius.inset,
                          bgcolor: tokens.raised,
                          border: `1px solid ${tokens.hairlineStrong}`,
                          boxShadow: '0 16px 40px rgba(0, 0, 0, 0.55)',
                        },
                      },
                    }}
                  >
                    {onCompareInvestments && (
                      <MenuItem
                        onClick={() => {
                          setMoreAnchor(null)
                          onCompareInvestments()
                        }}
                        sx={menuItemSx}
                      >
                        <TrendingUpRoundedIcon />
                        <Box>
                          {t('teamOpt.invest.buttonShort', 'Investments')}
                          <Typography component="span" sx={menuHintSx}>
                            {t(
                              'teamOpt.invest.menuHint',
                              'Constellations, signatures and rotations'
                            )}
                          </Typography>
                        </Box>
                      </MenuItem>
                    )}
                    <MenuItem
                      onClick={() => {
                        setMoreAnchor(null)
                        detailsOpen.set(true)
                        setSheetPictureOpen(true)
                      }}
                      sx={menuItemSx}
                    >
                      <ViewListRoundedIcon />
                      <Box>
                        {t('teamOpt.sheet.pictureTitle', 'Team sheet')}
                        <Typography component="span" sx={menuHintSx}>
                          {t(
                            'teamOpt.sheet.menuHint',
                            'A picture with the builds and rotation'
                          )}
                        </Typography>
                      </Box>
                    </MenuItem>
                    <MenuItem
                      onClick={() => {
                        setMoreAnchor(null)
                        setTeamCardOpen(true)
                      }}
                      sx={menuItemSx}
                    >
                      <ImageOutlinedIcon />
                      <Box>
                        {t('teamOpt.card.button', 'Team card')}
                        <Typography component="span" sx={menuHintSx}>
                          {t(
                            'teamOpt.card.menuHint',
                            'A picture of this result'
                          )}
                        </Typography>
                      </Box>
                    </MenuItem>
                  </Menu>
                  {sheetPictureOpen && (
                    <SheetPictureDialog
                      teamId={teamId}
                      members={members}
                      result={result}
                      details={details}
                      runTeamOpt={runTeamOpt}
                      rotationTime={rotationTime}
                      enemy={enemy}
                      onClose={() => setSheetPictureOpen(false)}
                    />
                  )}
                  {teamCardOpen && (
                    <TeamCardDialog
                      teamId={teamId}
                      result={result}
                      runTeamOpt={runTeamOpt}
                      rotationTime={rotationTime}
                      enemy={enemy}
                      onClose={() => setTeamCardOpen(false)}
                    />
                  )}
                </Box>
              </Box>

              <Box
                sx={{
                  gridArea: 'corner',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.25,
                  mt: -0.75,
                  mr: -0.75,
                  ...(wide && {
                    '@container (min-width: 1040px)': {
                      mt: 0,
                      alignSelf: 'center',
                      pl: 1,
                    },
                  }),
                }}
              >
                <Box
                  sx={{
                    display: 'none',
                    '@container (min-width: 640px)': { display: 'block' },
                  }}
                >
                  {layoutSwitch}
                </Box>
                <IconButton
                  aria-label={t('teamOpt.result.more', 'More actions')}
                  aria-haspopup="menu"
                  aria-expanded={!!moreAnchor}
                  onClick={(e) => setMoreAnchor(e.currentTarget)}
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: tokens.radius.control,
                    color: 'text.secondary',
                    ...quickSx,
                    '&:hover': {
                      color: 'text.primary',
                      bgcolor: alpha(giTokens.parchment, 0.07),
                    },
                  }}
                >
                  <MoreHorizRoundedIcon sx={{ fontSize: 20 }} />
                </IconButton>
                <Tooltip arrow title={discardLabel}>
                  <IconButton
                    onClick={() => setConfirmDiscard(true)}
                    aria-label={discardLabel}
                    sx={{
                      width: 34,
                      height: 34,
                      borderRadius: tokens.radius.control,
                      color: 'text.secondary',
                      ...quickSx,
                      '&:hover': {
                        color: 'text.primary',
                        bgcolor: alpha(giTokens.parchment, 0.07),
                      },
                    }}
                  >
                    <CloseIcon sx={{ fontSize: 19 }} />
                  </IconButton>
                </Tooltip>
              </Box>
            </Box>
            <EquipDiffDialog
              teamId={teamId}
              result={result}
              open={confirm && applied !== 'equip' && !stale}
              onClose={() => setConfirm(false)}
              onEquipped={() => setEquipped(true)}
            />
          </Box>
          {sheet ? (
            <ResultSheet
              teamId={teamId}
              members={members}
              result={result}
              details={details}
              runTeamOpt={runTeamOpt}
              rotationTime={rotationTime}
              enemy={enemy}
              reveal={reveal}
              onViewStats={viewStats}
              compare={compare}
              selected={selected}
              onSelect={(ck) =>
                onSelect && result.optimized.includes(ck)
                  ? () => onSelect(ck)
                  : undefined
              }
              onPicture={() => {
                detailsOpen.set(true)
                setSheetPictureOpen(true)
              }}
            />
          ) : (
            (compact ? members : ordered).map((member, i) => (
              <MemberResult
                key={member.characterKey}
                teamId={teamId}
                variant={compact ? 'compact' : i === 0 ? 'carry' : 'support'}
                revealDelay={reveal ? 140 + i * 80 : undefined}
                member={member}
                accent={accents[member.characterKey]}
                result={result}
                teamData={teamData}
                rotationTime={rotationTime}
                details={details}
                onViewStats={() => viewStats(member.characterKey)}
                erMeta={erMeta[member.characterKey]}
                weaponKeptBy={weaponCopies.get(member.characterKey)}
                compare={compare}
                excludedArts={excludedArts}
                onToggleExcluded={toggleExcluded}
                selected={selected === member.characterKey}
                onSelect={
                  onSelect && result.optimized.includes(member.characterKey)
                    ? () => onSelect(member.characterKey)
                    : undefined
                }
              />
            ))
          )}
        </BentoGrid>
        <MemberStatsDialog
          characterKey={statsOf}
          members={ordered}
          onChange={viewStats}
          onClose={() => setStatsOf(undefined)}
          result={result}
          details={details}
          teamOpt={runTeamOpt}
          rotationTime={rotationTime}
          compare={compare}
          teamData={teamData}
          buffs={buffs}
          onField={onField}
          gear={gear}
        />
        {/* the rotation as these builds play it, then the enemy's HP over the fight (a Stygian
            boss: its states too), as KQM theorycrafting's results show them */}
        {/* (the member picked above: its equipment, as the KQM tab's inspector, below the tiles) */}
        {inspector && <Box sx={{ mt: 2 }}>{inspector}</Box>}
        {supplement}
        {timeline}
        {fightEnemy && <FightTimeline enemy={fightEnemy} team={fight} />}
      </Box>
      <Dialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        aria-labelledby={discardTitleId}
      >
        <DialogTitle id={discardTitleId}>
          {t('teamOpt.result.discardTitle', 'Discard this result?')}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t(
              'teamOpt.result.discardInfo',
              'Run gear optimization again to calculate a result. Any builds you saved or equipped are kept.'
            )}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button autoFocus onClick={() => setConfirmDiscard(false)}>
            {t('teamOpt.runDialog.cancel', 'Cancel')}
          </Button>
          <Button
            color="error"
            onClick={() => {
              setConfirmDiscard(false)
              onDiscard()
            }}
          >
            {discardLabel}
          </Button>
        </DialogActions>
      </Dialog>
      <Toast
        open={!!lastExcluded}
        onClose={() => setLastExcluded(undefined)}
        duration={8000}
        id={lastExcluded?.id}
        icon={<ExcludeIcon />}
        message={
          lastExcluded?.before.excludedArtsOff
            ? t(
                'teamOpt.result.excludedOnToast',
                'Excluded from this team, and Excluded artifacts is on again. Run again to find builds without them.'
              )
            : t(
                'teamOpt.result.excludedToast',
                'Excluded from this team. Run again to find builds without it.'
              )
        }
        actions={
          <>
            <Button
              size="small"
              color="inherit"
              onClick={() => {
                if (!lastExcluded) return
                setTeamOpt((o) => restoreExcludedArts(o, lastExcluded.before))
                setLastExcluded(undefined)
              }}
            >
              {t('teamOpt.result.undo', 'Undo')}
            </Button>
            {onRunAgain && (
              <Button
                size="small"
                variant="contained"
                color="secondary"
                onClick={() => {
                  setLastExcluded(undefined)
                  onRunAgain()
                }}
              >
                {t('teamOpt.result.runAgain', 'Run again')}
              </Button>
            )}
          </>
        }
      />
    </Panel>
  )
}

/**
 * A short fact about the result on the figure's row (a warning, the picks, a change): small, its
 * whole text in the tooltip, an action at its end when it has one
 */
function HeadPill({
  tone,
  icon,
  tip,
  action,
  children,
}: {
  tone: 'warning' | 'success' | 'accent' | 'neutral'
  icon?: ReactNode
  tip?: ReactNode
  action?: { label: ReactNode; onClick: () => void } | false
  children: ReactNode
}) {
  const pill = (
    <Box
      component="span"
      sx={(theme) => {
        const color =
          tone === 'warning'
            ? theme.palette.warning.main
            : tone === 'success'
              ? theme.palette.success.main
              : tone === 'accent'
                ? theme.palette.primary.main
                : theme.palette.text.secondary
        return {
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.5,
          // (one line, unless it is wider than the row: a phone)
          minHeight: 24,
          py: 0.25,
          maxWidth: '100%',
          pl: icon ? 0.75 : 1,
          pr: action ? 0.25 : 1,
          borderRadius: '12px',
          fontSize: 12.5,
          fontWeight: 600,
          lineHeight: '20px',
          color,
          bgcolor: alpha(color, 0.1),
          boxShadow: `inset 0 0 0 1px ${alpha(color, 0.3)}`,
          cursor: tip ? 'help' : undefined,
          '& > svg': { fontSize: 14, flexShrink: 0 },
          ...numSx,
        }
      }}
    >
      {icon}
      {children}
      {action && (
        <ButtonBase
          onClick={action.onClick}
          sx={{
            ml: 0.25,
            px: 0.75,
            height: 20,
            borderRadius: tokens.radius.pill,
            fontSize: 12,
            fontWeight: 650,
            color: 'text.primary',
            bgcolor: 'action.hover',
            ...quickSx,
            ...focusSx,
            '&:hover': { bgcolor: 'action.selected' },
          }}
        >
          {action.label}
        </ButtonBase>
      )}
    </Box>
  )
  return tip ? (
    <Tooltip arrow title={tip}>
      {pill}
    </Tooltip>
  ) : (
    pill
  )
}

/** What Undo equip can put back now: everything, part of it (pieces moved since), or nothing */
function useEquipUndo(teamId: string) {
  const database = useDatabase()
  const undo = useTeam(teamId, (team) => team?.equipmentUndo)
  const arts = useDataManagerValues(database.arts)
  const weapons = useDataManagerValues(database.weapons)
  const builds = useDataManagerValues(database.builds)
  const status = useMemo(
    () =>
      undo && arts && weapons && builds
        ? teamEquipUndoStatus(database, undo)
        : undefined,
    [database, undo, arts, weapons, builds]
  )
  if (!undo || !status) return undefined
  const left = status.total - status.conflicts.length
  return {
    status,
    left,
    partial: !!status.conflicts.length,
    undo: () => undoTeamEquip(database, teamId, { partial: true }),
    dismiss: () => database.teams.set(teamId, { equipmentUndo: undefined }),
  }
}

function useEquipUndoText(state: ReturnType<typeof useEquipUndo>) {
  const { t } = useTranslation('page_team')
  if (!state) return undefined
  const { status, left, partial } = state
  return {
    tip: !partial
      ? t(
          'teamOpt.result.undoEquipHelp',
          'Restore the equipment and saved builds from before the last Equip action on this team.'
        )
      : left
        ? t('teamOpt.result.undoEquipPartial', {
            defaultValue:
              '{{left}} of {{total}} changes can go back: {{moved}} were changed since. Undo puts back the rest and leaves those as they are.',
            left,
            total: status.total,
            moved: status.conflicts.length,
          })
        : t(
            'teamOpt.result.undoEquipNone',
            'Everything Equip moved was changed since: nothing to put back.'
          ),
    label: !partial
      ? t('teamOpt.result.undoEquip', 'Undo equip')
      : left
        ? t('teamOpt.result.undoEquipRest', {
            defaultValue_one: 'Undo {{count}} change',
            defaultValue_other: 'Undo {{count}} changes',
            count: left,
          })
        : t('teamOpt.result.undoDismiss', 'Dismiss'),
  }
}

/** Undo the last Equip on this team, as a pill on the figure's row */
function EquipUndoPill({ teamId }: { teamId: string }) {
  const { t } = useTranslation('page_team')
  const state = useEquipUndo(teamId)
  const text = useEquipUndoText(state)
  if (!state || !text) return null
  return (
    <HeadPill
      tone={state.partial ? 'warning' : 'neutral'}
      icon={<UndoIcon />}
      tip={text.tip}
      action={{
        label: text.label,
        onClick: () => (state.left ? state.undo() : state.dismiss()),
      }}
    >
      {t('teamOpt.result.equippedShort', 'Equipped')}
    </HeadPill>
  )
}

export function TeamEquipUndo({ teamId }: { teamId: string }) {
  const state = useEquipUndo(teamId)
  const text = useEquipUndoText(state)
  if (!state || !text) return null
  return (
    <Notice
      icon={<CheckroomIcon />}
      actions={
        <Button onClick={() => (state.left ? state.undo() : state.dismiss())}>
          {text.label}
        </Button>
      }
    >
      {text.tip}
    </Notice>
  )
}

export function RestoreTeamBuildsButton({ teamId }: { teamId: string }) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const saved = useTeam(teamId, (team) => team?.savedOptimization)
  const [failed, setFailed] = useState(false)
  if (!saved) return null
  return (
    <>
      <Button
        size="small"
        color="inherit"
        onClick={() => setFailed(!restoreTeamBuilds(database, teamId))}
      >
        {t('teamOpt.result.restoreBuilds', 'Restore previous builds')}
      </Button>
      {failed && (
        <Typography role="alert" color="warning.main" sx={type.label}>
          {t(
            'teamOpt.result.restoreBuildsConflict',
            'The team selection or previous builds changed after saving. Review the affected builds to restore them.'
          )}
        </Typography>
      )}
    </>
  )
}

/** Characters' names, bold, separated by commas */
function Names({
  keys,
  gender,
}: {
  keys: readonly CharacterKey[]
  gender: 'F' | 'M'
}) {
  return (
    <>
      {keys.map((ck, i) => (
        <Fragment key={ck}>
          {i > 0 && ', '}
          <strong>
            <CharacterName characterKey={ck} gender={gender} />
          </strong>
        </Fragment>
      ))}
    </>
  )
}

/**
 * A line to read before using the result: an icon, the words, and its actions on the right.
 * Warning: something to fix or know (amber); otherwise a neutral raised strip (a confirmation).
 */
function Notice({
  tone = 'neutral',
  icon,
  actions,
  children,
}: {
  tone?: 'warning' | 'neutral'
  icon?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    // (the top space is inside: a Collapse opens it with the line, without a jump)
    <Box sx={{ pt: 1.25 }}>
      <Box
        role={tone === 'warning' ? 'alert' : undefined}
        sx={(theme) => ({
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: 1.5,
          rowGap: 0.75,
          minHeight: 40,
          px: 1.5,
          py: 0.875,
          borderRadius: tokens.radius.inset,
          fontSize: 13.5,
          lineHeight: 1.45,
          ...(tone === 'warning'
            ? {
                bgcolor: alpha(theme.palette.warning.main, 0.07),
                border: `1px solid ${alpha(theme.palette.warning.main, 0.28)}`,
              }
            : {
                bgcolor: tokens.raised,
                border: `1px solid ${tokens.hairlineStrong}`,
              }),
        })}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 1,
            flex: '1 1 280px',
            minWidth: 0,
            '& > svg': {
              fontSize: 18,
              mt: '1px',
              flexShrink: 0,
              color: tone === 'warning' ? 'warning.main' : 'text.secondary',
            },
          }}
        >
          {icon ?? <WarningAmberRoundedIcon />}
          <Box component="span" sx={{ minWidth: 0 }}>
            {children}
          </Box>
        </Box>
        {actions && (
          <Box sx={{ display: 'flex', gap: 0.75, ml: 'auto' }}>{actions}</Box>
        )}
      </Box>
    </Box>
  )
}

const isErShortfall = ({ path }: TeamOptShortfall) =>
  path[0] === 'basic' && path[1] === 'enerRech_'

/** What a build that misses `min` reaches, rounded, but never up to the minimum it misses */
const roundMissed = (value: number, min: number, digits: number) => {
  const rounded = +value.toFixed(digits)
  return rounded < +min.toFixed(digits)
    ? rounded
    : Math.floor(value * 10 ** digits) / 10 ** digits
}

/** A missed minimum with its stat: "Energy Recharge 191.8%, needs 194%" (`shortEr`: "ER …") */
function ShortfallText({
  shortfall,
  data,
  shortEr,
}: {
  shortfall: TeamOptShortfall
  data: UIData | undefined
  shortEr?: boolean
}) {
  const { t } = useTranslation('page_team')
  const { path, value, min } = shortfall
  const node = data?.getDisplayAt(path)
  const info = node?.info && resolveInfo(node.info)
  const key = path.at(-1) ?? ''
  const percent = info ? info.unit === '%' : key.endsWith('_')
  const [scale, unit] = percent ? [100, '%'] : [1, '']
  const digits = percent || Math.abs(min) < 100 ? 1 : 0
  const needs = t('teamOpt.result.reachesNeeds', {
    defaultValue: '{{value}}, needs {{min}}',
    value: `${roundMissed(value * scale, min * scale, digits)}${unit}`,
    // (the user's own figures: 130%, not 130.0000001%)
    min: `${+(min * scale).toFixed(digits)}${unit}`,
  })
  return (
    <>
      {shortEr && isErShortfall(shortfall) ? (
        t('teamOpt.result.erPill', {
          defaultValue: 'ER {{value}}',
          value: needs,
        })
      ) : (
        <>
          {info?.name ?? KeyMap.getStr(key) ?? key} {needs}
        </>
      )}
    </>
  )
}

/**
 * The requirements a member's build does not meet, each with its stat, what the build reaches and
 * what it needs. Why, on hover: no build of the member gets there with its settings (this is the
 * closest one), or it was kept as it is.
 */
export function Shortfalls({
  shortfalls,
  data,
  optimized,
  why,
}: {
  shortfalls: TeamOptShortfall[]
  /** The member's data: what names its requirements */
  data: UIData | undefined
  optimized: boolean
  /** Why no build reaches them (default: Team Optimize's reasons) */
  why?: string
}) {
  const { t } = useTranslation('page_team')
  return (
    <Tooltip
      arrow
      placement="top"
      title={
        why ??
        (optimized
          ? t(
              'teamOpt.result.unmetWhy',
              'No build reaches it with this member’s settings: its main stats, the sets it may use, the artifact levels and the weapons ticked. This build gets the closest. Lower the requirement, or allow more.'
            )
          : t(
              'teamOpt.result.unmetKept',
              'Kept as it is: its build does not reach it.'
            ))
      }
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 0.75,
          alignSelf: 'flex-start',
          maxWidth: '100%',
          cursor: 'help',
          color: 'warning.main',
        }}
      >
        <WarningAmberRoundedIcon
          sx={{ fontSize: 16, mt: '1px', flexShrink: 0 }}
        />
        <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {shortfalls.map((shortfall) => (
            <Typography
              key={shortfall.path.join('.')}
              sx={{ ...numSx, fontSize: 12.5, lineHeight: 1.5 }}
            >
              <ShortfallText shortfall={shortfall} data={data} />
            </Typography>
          ))}
        </Box>
      </Box>
    </Tooltip>
  )
}

/** A member's colour: its element's, from the theme */
export const elementColor = (theme: Theme, characterKey: CharacterKey) =>
  (theme.palette as unknown as Record<string, { main?: string } | undefined>)[
    getCharEle(characterKey)
  ]?.main ?? theme.palette.text.secondary

/** A member's ER requirement for a result (and any energy-weapon relief or live-setting change) */
interface MemberErMeta {
  /** Effective ER requirement (%) with the result's weapons (undefined: none set) */
  need?: number
  /** ER requirement (%) before team energy weapons lowered it */
  base?: number
  /** Percent points lowered by team energy weapons */
  relief?: number
  /** Whether `need` comes from the ER calculator vs manual Min ER */
  fromCalc: boolean
  /** Calculator mode: Burst set to Unused */
  burstUnused?: boolean
  /** Team energy weapons that lowered the requirement */
  energyWeapons?: WeaponKey[]
  /** Current ER requirement (%) from live settings, when different from this result's */
  liveNeed?: number
}

/** Format an ER percentage cleanly: whole when integer, else 1 decimal */
const formatErPct = (value: number) =>
  Math.abs(value - Math.round(value)) < 0.05
    ? `${Math.round(value)}%`
    : `${+value.toFixed(1)}%`

/** Compact pill showing a member's ER requirement (and warning when the build falls short) */
function MemberErPill({
  meta,
  shortfall,
  actualEr,
}: {
  meta: MemberErMeta | undefined
  shortfall?: TeamOptShortfall
  /** Reached ER (%) when Final stats have loaded */
  actualEr?: number
}) {
  const { t } = useTranslation('page_team')
  const need = shortfall ? shortfall.min * 100 : meta?.need
  const isShort = !!shortfall
  const reliefWeapons = [...new Set(meta?.energyWeapons)]

  const tip = (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.375 }}>
      <Box component="span" sx={{ fontWeight: 600 }}>
        {isShort
          ? t('teamOpt.result.erShortTip', {
              defaultValue: 'ER {{value}} / {{min}} required (not met)',
              value: formatErPct(
                roundMissed(shortfall.value * 100, shortfall.min * 100, 1)
              ),
              min: formatErPct(shortfall.min * 100),
            })
          : need !== undefined
            ? t('teamOpt.result.erReqTip', {
                defaultValue: 'ER requirement: {{value}}',
                value: formatErPct(need),
              })
            : t('teamOpt.result.erNoneTip', 'No Energy Recharge requirement')}
      </Box>
      {actualEr !== undefined && !isShort && (
        <Box component="span" sx={{ opacity: 0.85 }}>
          {t('teamOpt.result.erReachedTip', {
            defaultValue: 'Build reaches {{value}}',
            value: formatErPct(actualEr),
          })}
        </Box>
      )}
      {meta?.burstUnused && (
        <Box component="span" sx={{ opacity: 0.8 }}>
          {t('teamOpt.result.erBurstUnused', 'Burst unused in ER calculator')}
        </Box>
      )}
      {meta?.relief !== undefined &&
        meta.relief > 0 &&
        meta.base !== undefined && (
          <Box component="span" sx={{ opacity: 0.85 }}>
            {t('teamOpt.result.erReducedTip', {
              defaultValue: 'Lowered −{{relief}}% from {{base}}',
              relief: +meta.relief.toFixed(1),
              base: formatErPct(meta.base),
            })}
            {reliefWeapons.length > 0 && (
              <>
                {' ('}
                {reliefWeapons.map((key, i) => (
                  <Fragment key={key}>
                    {i > 0 && ', '}
                    <WeaponName weaponKey={key} />
                  </Fragment>
                ))}
                {')'}
              </>
            )}
          </Box>
        )}
      {meta?.liveNeed !== undefined && (
        <Box component="span" sx={{ color: 'warning.main' }}>
          {t('teamOpt.result.erNowTip', {
            defaultValue: 'Current setting: {{value}}',
            value: formatErPct(meta.liveNeed),
          })}
        </Box>
      )}
    </Box>
  )

  const active = need !== undefined && need > 100
  // (the ER the build reaches once its stats are in, as its stats window says; before that the
  // requirement, marked as one)
  const label = isShort
    ? `${formatErPct(roundMissed(shortfall.value * 100, shortfall.min * 100, 1))} / ${formatErPct(shortfall.min * 100)}`
    : actualEr !== undefined
      ? t('teamOpt.result.erPill', {
          defaultValue: 'ER {{value}}',
          value: formatErPct(actualEr),
        })
      : need !== undefined
        ? t('teamOpt.result.erPillNeed', {
            defaultValue: 'ER ≥{{value}}',
            value: formatErPct(need),
          })
        : t('teamOpt.result.erNoneShort', 'No ER')

  return (
    <Tooltip arrow title={tip}>
      <Box
        component="span"
        aria-label={
          need !== undefined
            ? t('teamOpt.result.erReqTip', {
                defaultValue: 'ER requirement: {{value}}',
                value: formatErPct(need),
              })
            : t('teamOpt.result.erNoneTip', 'No Energy Recharge requirement')
        }
        sx={(theme) =>
          erPillSx(theme, isShort ? 'short' : active ? 'met' : 'none')
        }
      >
        {(isShort || active) && <StatIcon statKey="enerRech_" />}
        {label}
      </Box>
    </Tooltip>
  )
}

/** A link-like action in the result's one-line summary (Recalculate) */
const metaLinkSx: SxProps<Theme> = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 0.5,
  font: 'inherit',
  fontWeight: 600,
  color: 'text.primary',
  borderRadius: 0.5,
  textDecoration: 'underline',
  textDecorationColor: alpha(giTokens.parchment, 0.25),
  textUnderlineOffset: '4px',
  ...quickSx,
  ...focusSx,
  '& svg': { fontSize: 15 },
  '&:hover': { textDecorationColor: giTokens.parchment },
  '&.Mui-disabled': { color: 'text.secondary' },
}
const menuItemSx: SxProps<Theme> = {
  gap: 1.5,
  py: 1,
  alignItems: 'flex-start',
  fontSize: 13.5,
  fontWeight: 600,
  '& > svg': { fontSize: 18, mt: '1px', color: 'text.secondary' },
}
const menuHintSx: SxProps<Theme> = {
  display: 'block',
  fontSize: 12,
  fontWeight: 450,
  color: 'text.secondary',
  mt: 0.125,
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** A member's card coming in: a fade and a short rise, after its turn (`animationDelay`) */
const cardInSx = {
  '@keyframes teamOptCardIn': {
    from: { opacity: 0, transform: 'translateY(14px) scale(.98)' },
    to: { opacity: 1, transform: 'none' },
  },
  animation: 'teamOptCardIn .55s cubic-bezier(.2,.7,.2,1) both',
} as const

function MemberResult({
  teamId,
  member,
  variant,
  accent,
  revealDelay,
  result,
  teamData,
  rotationTime,
  details,
  onViewStats,
  erMeta,
  weaponKeptBy,
  compare,
  excludedArts,
  onToggleExcluded,
  selected,
  onSelect,
}: {
  teamId: string
  member: TeamOptMember
  /** The large tile (the most damage), one of the others, or a card of the compact layout (no art) */
  variant: 'carry' | 'support' | 'compact'
  /** Its colour in the team's damage share (its element's) */
  accent?: string
  /** It comes in after this long (ms), as a fresh result is revealed */
  revealDelay?: number
  result: TeamOptResult
  teamData: TeamData | undefined
  rotationTime?: number
  details: ResultDetailsData | undefined
  /** Opens the modal with its stats and damage */
  onViewStats: () => void
  /** ER requirement metadata for this member in this result */
  erMeta: MemberErMeta | undefined
  /** The member who keeps the weapon this one shares (a copy it would need) */
  weaponKeptBy?: CharacterKey
  /** Its changes against its equipped build are shown */
  compare: boolean
  /** Artifacts excluded from the team's optimization, and the toggle */
  excludedArts: ReadonlySet<string>
  onToggleExcluded: (id: string) => void
  /** Its equipment is compared below (the inspector), and choosing it */
  selected?: boolean
  onSelect?: () => void
}) {
  const {
    characterKey,
    artifactIds,
    weaponId: currentWeaponId,
    isTc,
    loadoutDatum,
  } = member
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const constellation = memberCharacter(database, member)?.constellation
  const level = memberLevel(database, member)
  const memberData = teamData?.[characterKey]?.target
  const talents =
    memberData &&
    (['auto', 'skill', 'burst'] as const).map((talent) => ({
      talent,
      level: memberData.get(input.total[talent]).value,
      boosted: !!memberData.get(input.total[`${talent}Boost`]).value,
    }))
  const build = result.builds[characterKey]
  const tcBuild = isTc
    ? database.buildTcs.get(loadoutDatum.buildTcId)
    : undefined
  const optimized = result.optimized.includes(characterKey)
  const before = result.before.members[characterKey] ?? 0
  const after = result.after.members[characterKey] ?? 0
  const sets = useMemo(() => {
    const count: Partial<Record<ArtifactSetKey, number>> = {}
    for (const id of Object.values(build ?? {})) {
      const setKey = id ? database.arts.get(id)?.setKey : undefined
      if (setKey) count[setKey] = (count[setKey] ?? 0) + 1
    }
    return Object.entries(count)
      .filter(([, n]) => n >= 2)
      .sort(([, a], [, b]) => b - a) as [ArtifactSetKey, number][]
  }, [build, database])
  // no build of its artifacts keeps to its set rules: it kept the one it had
  const unmet = result.after.unmet[characterKey]
  const shortfalls = result.after.shortfalls?.[characterKey]
  const erShortfall = shortfalls?.find(
    (s) => s.path[0] === 'basic' && s.path[1] === 'enerRech_'
  )
  const actualErNode = details?.after[characterKey]?.find(
    ([k]) => k === 'enerRech_'
  )?.[1]
  const actualEr =
    actualErNode !== undefined ? actualErNode.value * 100 : undefined
  const weaponId = result.weapons?.[characterKey]
  const weapon = weaponId ? database.weapons.get(weaponId) : undefined
  const pieces =
    build && Object.values(build).map((id) => database.arts.get(id))
  const newWeapon =
    compare && optimized && !!weaponId && weaponId !== currentWeaponId
  const equippedWeapon = newWeapon
    ? database.weapons.get(currentWeaponId)
    : undefined
  // none of the ticked weapons was free for it: it kept one that is not ticked
  const unticked = !!result.untickedWeapons?.includes(characterKey)
  /** What the team's energy weapons lowered its Energy Recharge requirement by */
  const energy = result.energy?.[characterKey]
  /** Its part of the team's damage */
  const share = result.after.total > 0 ? after / result.after.total : 0
  const beforeRate = before / (result.beforeRotationTime ?? (rotationTime || 1))
  const afterRate = after / (rotationTime || 1)
  const ownChange = beforeRate > 0 ? afterRate / beforeRate - 1 : 0

  const carry = variant === 'carry'
  const compactCard = variant === 'compact'
  const dpsUnit = rotationTime
    ? t('teamOpt.result.dpsUnit', 'DPS')
    : t('teamOpt.result.own', 'own damage')
  const gain = compare && before > 0 && Math.abs(ownChange) >= 0.0005 && (
    <Box
      component="span"
      sx={{
        ml: 0.75,
        fontWeight: 650,
        color: ownChange > 0 ? 'success.main' : 'warning.main',
      }}
    >
      {formatGain(ownChange)}
    </Box>
  )
  const shareTip = rotationTime
    ? t('teamOpt.result.shareDps', 'Its share of the team’s DPS')
    : t('teamOpt.result.share', 'Its share of the team’s damage')
  const overArt = { textShadow: '0 2px 18px rgba(0, 0, 0, .55)' } as const
  // (of a team where nobody was optimized, the result says so once)
  const kept = !optimized && !!result.optimized.length && (
    <TagText>{t('teamOpt.result.kept', 'Kept')}</TagText>
  )
  const tags = (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 0.625,
        rowGap: 0.5,
        mt: 0.625,
        minWidth: 0,
      }}
    >
      {level && (
        <Tooltip
          arrow
          title={
            level.level >= maxLevel
              ? t('teamOpt.result.level', {
                  defaultValue: 'Level {{level}}',
                  level: level.level,
                })
              : t('teamOpt.result.levelBelow', {
                  defaultValue:
                    'Level {{level}}, below {{max}} (its ascension allows up to {{cap}})',
                  level: level.level,
                  max: maxLevel,
                  cap: level.cap,
                })
          }
        >
          <span>
            <LevelBadge
              level={level.level}
              prefix={t('teamOpt.result.levelShort', 'Lv.')}
            />
          </span>
        </Tooltip>
      )}
      {constellation !== undefined && (
        <Tooltip
          arrow
          title={t('teamOpt.result.constellation', {
            defaultValue: 'Constellation {{value}}',
            value: constellation,
          })}
        >
          <span>
            <ConsBadge value={constellation} />
          </span>
        </Tooltip>
      )}
      {talents && (
        <Tooltip
          arrow
          title={t('teamOpt.result.talents', {
            defaultValue:
              'Talents: Normal Attack {{auto}}, Elemental Skill {{skill}}, Elemental Burst {{burst}}',
            auto: talents[0].level,
            skill: talents[1].level,
            burst: talents[2].level,
          })}
        >
          <span>
            <TalentBadge levels={talents} />
          </span>
        </Tooltip>
      )}
      <MemberErPill meta={erMeta} shortfall={erShortfall} actualEr={actualEr} />
      {weaponKeptBy && (
        <Tooltip
          arrow
          title={
            <>
              <CharacterName characterKey={weaponKeptBy} gender={gender} />{' '}
              {t(
                'teamOpt.result.weaponCopyTip',
                'uses this weapon too and keeps it: this build needs another copy (Equip leaves this member its own weapon).'
              )}
            </>
          }
        >
          <span>
            <TagText>{t('teamOpt.result.weaponCopy', 'Another copy')}</TagText>
          </span>
        </Tooltip>
      )}
      {!compactCard && kept}
    </Box>
  )
  const strip = tileStrip(variant)

  return (
    <Box
      className={`bento-member bento-${variant}`}
      data-member={member.characterKey}
      sx={(theme) => ({
        ...memberTileSx(theme, selected, revealDelay),
        p: compactCard ? 1.5 : 2,
        display: 'flex',
        flexDirection: 'column',
      })}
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
          gap: compactCard ? 1.25 : 1.5,
          minWidth: 0,
          pb: compactCard ? 0.5 : 1.25,
          ...(carry && {
            '@container (min-width: 600px)': { maxWidth: '58%' },
          }),
        }}
      >
        {/* who, and their damage, over their art; clicking picks the member for the inspector */}
        <Box
          {...(onSelect && {
            component: ButtonBase,
            role: 'tab',
            'aria-selected': !!selected,
            onClick: onSelect,
          })}
          sx={{
            display: 'flex',
            width: '100%',
            textAlign: 'left',
            borderRadius: tokens.radius.control,
            ...overArt,
            ...(carry
              ? {
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  justifyContent: 'flex-end',
                  minHeight: strip - 24,
                  '@container (min-width: 600px)': {
                    minHeight: 0,
                    justifyContent: 'flex-start',
                    pt: 0.5,
                  },
                }
              : {
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  // (compact: its badges on a line of their own, the same height on every card, so
                  // the cards' pieces line up)
                  ...(compactCard && { flexWrap: 'wrap', rowGap: 0.25 }),
                  minHeight: compactCard ? 66 : Math.max(0, strip - 28),
                }),
            ...(onSelect && { ...quickSx, ...focusSx }),
          }}
        >
          {carry ? (
            <>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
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
                    bgcolor: accent ?? giTokens.parchment,
                    textShadow: 'none',
                  }}
                >
                  {t('teamOpt.result.mainDps', 'Main DPS')}
                </Box>
                <Tooltip arrow title={shareTip}>
                  <Box
                    component="span"
                    sx={{ ...smallLabelSx, ...numSx, color: 'text.secondary' }}
                  >
                    {t('teamOpt.result.shareOfTeam', {
                      defaultValue: '{{share}} of team',
                      share: formatShare(share),
                    })}
                  </Box>
                </Tooltip>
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
                <CharacterName characterKey={characterKey} gender={gender} />
              </Typography>
              {tags}
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'baseline',
                  flexWrap: 'wrap',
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
                  {formatRateShort(after, rotationTime)}
                </Typography>
                <Typography
                  component="span"
                  sx={{
                    fontSize: 14,
                    fontWeight: 550,
                    color: 'text.secondary',
                  }}
                >
                  {dpsUnit}
                  {gain}
                </Typography>
              </Box>
            </>
          ) : (
            <>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.25,
                  minWidth: 0,
                }}
              >
                {compactCard && (
                  <MemberAvatar characterKey={characterKey} size={40} />
                )}
                <Box sx={{ minWidth: 0 }}>
                  <Typography
                    noWrap
                    sx={{
                      fontSize: compactCard ? 16 : 19,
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
                  {compactCard ? kept : tags}
                </Box>
              </Box>
              <Tooltip arrow title={shareTip}>
                <Box
                  sx={{
                    flexShrink: 0,
                    textAlign: 'right',
                    cursor: 'default',
                    ...numSx,
                  }}
                >
                  <Typography
                    component="span"
                    sx={{
                      ...numSx,
                      display: 'block',
                      fontSize: compactCard ? 20 : 24,
                      fontWeight: 750,
                      letterSpacing: '-0.035em',
                      lineHeight: 1.1,
                    }}
                  >
                    {formatRateShort(after, rotationTime)}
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
                    {dpsUnit} · {formatShare(share)}
                    {gain}
                  </Typography>
                </Box>
              </Tooltip>
              {compactCard && (
                <Box sx={{ flexBasis: '100%', minWidth: 0 }}>{tags}</Box>
              )}
            </>
          )}
        </Box>

        {/* (a theorycraft build: its pieces, weapon and sets as they are) */}
        {!build && tcBuild && (
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 1.25,
              ...(carry && {
                '@container (min-width: 600px)': { maxWidth: 430 },
              }),
            }}
          >
            <TcBuildGear buildTc={tcBuild} />
          </Box>
        )}
        {build && (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
              gap: 0.75,
              ...(carry && {
                '@container (min-width: 600px)': { maxWidth: 430 },
              }),
            }}
          >
            {allArtifactSlotKeys.map((slotKey) => {
              const id = build[slotKey]
              const equippedId = artifactIds[slotKey]
              const isNew = compare && optimized && id !== equippedId
              const artifact = id ? database.arts.get(id) : undefined
              const equippedArtifact =
                isNew && equippedId ? database.arts.get(equippedId) : undefined
              const item = (
                <ArtifactCardPico
                  artifactObj={artifact}
                  slotKey={slotKey}
                  disableTooltip={isNew}
                  hideMaxLevel
                  hideMainStat
                />
              )
              const excluded = !!id && excludedArts.has(id)
              const excludeLabel = excluded
                ? t('teamOpt.result.include', 'Use it again')
                : t(
                    'teamOpt.result.exclude',
                    "Exclude from this team's optimization"
                  )
              return (
                <Box
                  key={slotKey}
                  sx={{
                    position: 'relative',
                    minWidth: 0,
                    transition: `filter .2s ${EASE}`,
                    '@media (hover: hover)': {
                      '&:hover': { filter: 'brightness(1.12)' },
                    },
                    '@media (prefers-reduced-motion: reduce)': {
                      transition: 'none',
                    },
                    // the exclude button: on hover or focus, always on touch screens and once excluded
                    '& .exclude-art': { opacity: excluded ? 1 : 0 },
                    '&:hover .exclude-art, &:focus-within .exclude-art': {
                      opacity: 1,
                    },
                    '@media (hover: none)': {
                      '& .exclude-art': { opacity: 1 },
                    },
                    borderRadius: 1.5,
                    overflow: 'hidden',
                    boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, 0.08)}`,
                    // new to the member (comparing): a ring and a dot in the signal colour
                    outline: isNew ? `2px solid ${giTokens.signal}` : undefined,
                    outlineOffset: 1,
                  }}
                >
                  <Box sx={{ position: 'relative' }}>
                    {isNew && <NewDot />}
                    <Box
                      sx={{
                        opacity: excluded ? 0.35 : 1,
                        filter: excluded ? 'grayscale(1)' : undefined,
                        transition: 'opacity .12s, filter .12s',
                      }}
                    >
                      {isNew ? (
                        <BootstrapTooltip
                          placement="top"
                          disableInteractive
                          describeChild
                          slotProps={comparisonTooltipProps}
                          title={
                            <EquipmentComparison
                              savedBuild={loadoutDatum.buildType === 'real'}
                              outgoing={
                                equippedArtifact && {
                                  id: equippedArtifact.id,
                                  slotKey,
                                  builds: result.builds,
                                }
                              }
                              equipped={
                                equippedArtifact && (
                                  <ArtifactDetails art={equippedArtifact} />
                                )
                              }
                              optimized={
                                artifact && <ArtifactDetails art={artifact} />
                              }
                            />
                          }
                        >
                          <Box tabIndex={0} sx={focusSx}>
                            <Box component="span" sx={visuallyHidden}>
                              {t(
                                'teamOpt.result.compareArtifact',
                                'Compare artifact'
                              )}{' '}
                              <ArtifactSlotName slotKey={slotKey} />
                            </Box>
                            {item}
                          </Box>
                        </BootstrapTooltip>
                      ) : (
                        item
                      )}
                    </Box>
                    {excluded && (
                      <Typography
                        sx={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          textAlign: 'center',
                          fontSize: 12,
                          fontWeight: 650,
                          lineHeight: 1.1,
                          pointerEvents: 'none',
                          textShadow: '0 0 4px rgba(0,0,0,0.9)',
                        }}
                      >
                        {t('teamOpt.result.excluded', 'Excluded')}
                      </Typography>
                    )}
                  </Box>
                  {artifact && (
                    <Typography noWrap sx={pieceCaptionSx}>
                      {mainStatCaption(artifact.mainStatKey, t)}
                    </Typography>
                  )}
                  {id && (
                    <Tooltip arrow title={excludeLabel}>
                      <IconButton
                        className="exclude-art"
                        size="small"
                        aria-label={excludeLabel}
                        aria-pressed={excluded}
                        onClick={() => onToggleExcluded(id)}
                        sx={{
                          position: 'absolute',
                          top: 2,
                          right: 2,
                          p: 0.25,
                          zIndex: 1,
                          transition:
                            'opacity .12s, color .12s, background-color .12s',
                          color: excluded ? 'warning.main' : 'text.primary',
                          bgcolor: alpha(tokens.raised, 0.88),
                          '&:hover': { bgcolor: tokens.hover },
                          ...focusSx,
                          '@media (prefers-reduced-motion: reduce)': {
                            transition: 'none',
                          },
                          // (a finger needs about 40 px: the button stays small, its touch area not)
                          '@media (pointer: coarse)': {
                            p: 0.5,
                            '&::after': {
                              content: '""',
                              position: 'absolute',
                              inset: -8,
                            },
                          },
                        }}
                      >
                        {excluded ? (
                          <UndoIcon sx={{ fontSize: 16 }} />
                        ) : (
                          <ExcludeIcon sx={{ fontSize: 16 }} />
                        )}
                      </IconButton>
                    </Tooltip>
                  )}
                </Box>
              )
            })}
          </Box>
        )}

        {/* the weapon (details on hover), the sets, the energy weapons' help */}
        {(weapon || pieces?.some(Boolean) || energy) && (
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 0.875,
              pt: 1.25,
              borderTop: hairline,
            }}
          >
            {weapon && (
              <BootstrapTooltip
                placement="top"
                disableInteractive
                describeChild={newWeapon}
                slotProps={newWeapon ? comparisonTooltipProps : undefined}
                title={
                  newWeapon ? (
                    <EquipmentComparison
                      savedBuild={loadoutDatum.buildType === 'real'}
                      equipped={
                        equippedWeapon && (
                          <WeaponDetails weapon={equippedWeapon} />
                        )
                      }
                      optimized={<WeaponDetails weapon={weapon} />}
                    />
                  ) : (
                    <WeaponDetails weapon={weapon} />
                  )
                }
              >
                <Box
                  tabIndex={newWeapon ? 0 : undefined}
                  aria-label={
                    newWeapon
                      ? t('teamOpt.result.compareWeapon', 'Compare weapons')
                      : undefined
                  }
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    alignSelf: 'flex-start',
                    maxWidth: '100%',
                    cursor: 'default',
                  }}
                >
                  <WeaponThumb
                    weapon={weapon}
                    highlight={newWeapon}
                    size={40}
                    showRefinement={false}
                  />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      sx={{
                        fontSize: 13.5,
                        fontWeight: 600,
                        letterSpacing: '-0.005em',
                        lineHeight: 1.3,
                      }}
                      noWrap
                    >
                      <WeaponName weaponKey={weapon.key} />
                    </Typography>
                    <Typography
                      sx={{
                        ...type.label,
                        ...numSx,
                        fontSize: 12,
                        fontWeight: 450,
                        lineHeight: 1.35,
                        color: unticked
                          ? 'warning.main'
                          : newWeapon
                            ? giTokens.signal
                            : 'text.secondary',
                      }}
                    >
                      {unticked
                        ? t(
                            'teamOpt.result.untickedWeapon',
                            'Not ticked: kept, no ticked weapon was free'
                          )
                        : !compare
                          ? t('teamOpt.weapons.levelRef', {
                              defaultValue: 'Lv. {{level}} · R{{refinement}}',
                              level: weapon.level,
                              refinement: weapon.refinement,
                            })
                          : newWeapon
                            ? t('teamOpt.result.newWeapon', 'New weapon')
                            : t('teamOpt.result.sameWeapon', 'Same weapon')}
                    </Typography>
                  </Box>
                </Box>
              </BootstrapTooltip>
            )}
            {!!sets.length && (
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: 0.5,
                }}
              >
                {sets.map(([setKey, n]) => (
                  <ArtifactSetTooltip key={setKey} setKey={setKey} numInSet={n}>
                    <Box
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 0.875,
                        maxWidth: '100%',
                        cursor: 'default',
                      }}
                    >
                      <Box
                        component="img"
                        src={artifactAsset(setKey, 'flower')}
                        alt=""
                        sx={{ width: 18, height: 18, flexShrink: 0 }}
                      />
                      <Typography
                        sx={{
                          ...type.label,
                          fontSize: 12.5,
                          fontWeight: 450,
                          lineHeight: 1.3,
                          ...numSx,
                        }}
                        noWrap
                      >
                        <Box
                          component="span"
                          sx={{ fontWeight: 650, color: 'text.primary' }}
                        >
                          {n >= 4 ? 4 : 2}×
                        </Box>{' '}
                        <ArtifactSetName setKey={setKey} />
                      </Typography>
                    </Box>
                  </ArtifactSetTooltip>
                ))}
              </Box>
            )}
            {pieces?.some(Boolean) && (
              <GearRatingProvider
                teamId={teamId}
                characterKey={characterKey}
                gear={bareGear(pieces, weapon)}
              >
                <GearRatingLine
                  arts={pieces}
                  before={
                    compare && optimized && !isTc
                      ? Object.values(artifactIds).map((id) =>
                          database.arts.get(id)
                        )
                      : undefined
                  }
                  lossColor="warning.main"
                />
              </GearRatingProvider>
            )}
            {energy && (
              <Typography
                sx={{
                  ...type.label,
                  fontSize: 12,
                  fontWeight: 450,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  minWidth: 0,
                }}
              >
                <BoltIcon
                  sx={{ fontSize: 15, color: 'text.secondary', flexShrink: 0 }}
                />
                <Box
                  component="span"
                  sx={{
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {t('teamOpt.result.energy', {
                    defaultValue: 'ER requirement −{{value}}%',
                    value: energy.relief,
                  })}
                  {' · '}
                  {energy.weaponIds.map((id, j) => {
                    const energyWeapon = database.weapons.get(id)
                    return (
                      energyWeapon && (
                        <Fragment key={id}>
                          {j ? ', ' : ''}
                          <WeaponName weaponKey={energyWeapon.key} />
                        </Fragment>
                      )
                    )
                  })}
                </Box>
              </Typography>
            )}
          </Box>
        )}
        {shortfalls?.length ? (
          <Shortfalls
            shortfalls={shortfalls}
            data={teamData?.[characterKey]?.target}
            optimized={optimized}
          />
        ) : (
          // (a result saved before the requirements were detailed)
          !!unmet?.length && (
            <Typography
              sx={{
                fontSize: 12.5,
                color: 'warning.main',
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
              }}
            >
              <WarningAmberRoundedIcon sx={{ fontSize: 16 }} />
              {t('teamOpt.result.unmet', {
                defaultValue: '{{count}} requirement not met',
                count: unmet.length,
              })}
            </Typography>
          )
        )}
      </Box>
      <Box
        sx={{
          position: 'relative',
          zIndex: 1,
          mt: 'auto',
          ...(carry && {
            '@container (min-width: 600px)': { width: '58%' },
          }),
        }}
      >
        <ViewStatsButton onClick={onViewStats} />
      </Box>
    </Box>
  )
}

/** Opens the member's stats and damage (a modal): the card's foot */
export function ViewStatsButton({
  onClick,
  disabled,
  compact,
}: {
  onClick: () => void
  disabled?: boolean
  /** A pill in the tile's corner (shown on hover), not the card's foot across it */
  compact?: boolean
}) {
  const { t } = useTranslation('page_team')
  return (
    <ButtonBase
      onClick={onClick}
      disabled={disabled}
      aria-haspopup="dialog"
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0.5,
        ...(compact
          ? {
              pl: 1.25,
              pr: 0.75,
              minHeight: 30,
              borderRadius: 999,
              border: `1px solid ${alpha(giTokens.parchment, 0.16)}`,
              bgcolor: giTokens.panelRaised,
              boxShadow: '0 6px 18px -6px rgba(0, 0, 0, .6)',
            }
          : {
              width: 'calc(100% + 24px)',
              mx: -1.5,
              mb: -1.5,
              minHeight: 38,
              borderTop: hairline,
              borderBottomLeftRadius: 'inherit',
              borderBottomRightRadius: 'inherit',
            }),
        color: 'text.secondary',
        fontSize: 12.5,
        fontWeight: 600,
        ...quickSx,
        '& .view-stats-arrow': { transition: `transform .2s ${EASE}` },
        '&:hover': {
          color: 'text.primary',
          bgcolor: compact
            ? giTokens.panelHover
            : alpha(giTokens.parchment, 0.045),
        },
        '&:hover .view-stats-arrow': { transform: 'translateX(2px)' },
        '&:active': { bgcolor: alpha(giTokens.parchment, 0.07) },
        ...focusSx,
        '@media (prefers-reduced-motion: reduce)': {
          '& .view-stats-arrow': { transition: 'none' },
          '&:hover .view-stats-arrow': { transform: 'none' },
        },
      }}
    >
      {t('teamOpt.result.viewStats', 'View stats')}
      <ChevronRightRoundedIcon
        className="view-stats-arrow"
        sx={{ fontSize: 18 }}
      />
    </ButtonBase>
  )
}

// (moved to gi/ui so the Teams page can show the same tooltip)
// (the weapon tooltip lives in gi/ui now; this file's users still take it from here)
export { WeaponDetails, WeaponThumb }
