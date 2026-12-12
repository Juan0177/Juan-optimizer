import {
  aboveBottomBar,
  CardThemed,
  InfoTooltipInline,
  ModalWrapper,
} from '@genshin-optimizer/common/ui'
import {
  calculateEnergyRecharge,
  syncEnergyCalculator,
  trackedEnergyFromRotation,
  withRotationEnergy,
} from '@genshin-optimizer/engine/energy'
import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import { withScenarioBurstEvery } from '@genshin-optimizer/engine/optimizers/rotation'
import type {
  FrameData,
  RotationAction,
  RotationMember,
  RotationTemplate,
  SimHit,
} from '@genshin-optimizer/engine/sim'
import {
  actionFrameDefaults,
  isSacrificialWeapon,
  kitModels,
  STEADY_COUNTED,
  STEADY_REPEATS,
  templatesForTeam,
} from '@genshin-optimizer/engine/sim'
import type {
  TeamDataOverrides,
  TeamOptMember,
  WrittenRotation,
} from '@genshin-optimizer/engine/team'
import {
  kqmBurstEvery,
  parseFrameData,
  parseTiming,
  simulateWritten,
  simulateWrittenAsync,
  teamBurstEvery,
  writtenCopyShare,
  writtenSeconds,
  writtenWaits,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocGenderedCharKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack, TeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { CharacterName, Toast } from '@genshin-optimizer/gi/ui'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import AddIcon from '@mui/icons-material/Add'
import CloseIcon from '@mui/icons-material/Close'
import HourglassBottomRoundedIcon from '@mui/icons-material/HourglassBottomRounded'
import PlaylistAddCheckRoundedIcon from '@mui/icons-material/PlaylistAddCheckRounded'
import TuneIcon from '@mui/icons-material/Tune'
import type { Theme } from '@mui/material'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Divider,
  IconButton,
  Link,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from '@mui/material'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import {
  Fragment,
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { AttackEditor } from './AttackEditor'
import { HitLabel, useAttackInfo, variantColor } from './AttackName'
import type { TeamBuff } from './buffs'
import { buffsForAttacker, useTeamBuffs } from './buffs'
import { useDraftEnergy } from './draftEnergy'
import { FrameDataPanel } from './FrameDataPanel'
import { attackHitGroup } from './hitLabel'
import { MemberAvatar } from './MemberAvatar'
import { hasReactions, ReactionSummary } from './ReactionSummary'
import { ReactionsSummary } from './ReactionsSummary'
import { RotationCode } from './RotationCode'
import { TemplatesButton } from './RotationTemplates'
import type { TimelineMoment } from './RotationTimeline'
import { laneColor, RotationTimeline, SHORT_SCREEN } from './RotationTimeline'
import type { RotationTimingSettings } from './RotationTiming'
import {
  DEFAULT_SWAP_FRAMES,
  firstRotations,
  frameOverrides,
  RotationsDropdown,
  STEADY_RANGE,
  timingPing,
} from './RotationTiming'
import {
  applySavedRotationAsync,
  applyWritten,
  cadencePrint,
  cadenceReplay,
  enemyPrint,
  enemyReplay,
  tabBurstEvery,
  useMemberNames,
  useSimTeam,
} from './rotationReplay'
import type { WriterUndo } from './rotationStore'
import {
  cadenceKey,
  consKey,
  copiedKey,
  editedByHand,
  enemyKey,
  exampleRotation,
  frameDataKey,
  manualAttacksKey,
  openerDraftKey,
  openerKey,
  playedKey,
  readStored,
  restoreWriterUndo,
  rotationIdOf,
  saveDrafts,
  scopeAttacks,
  timedGearPrintPrefix,
  timingKey,
  timingOpenKey,
  useAppliedRotation,
  useRotationSettings,
  useRotationText,
  useStored,
  writeStored,
} from './rotationStore'
import { starterRotation, templateText } from './rotationText'
import { teamQuickTokens, teamSyntaxRows } from './rotationWriterHints'
import { useSimText } from './simText'
import { TimelineDetailDialog } from './TimelineDetailDialog'
import { useMomentFigures, useTimelineFigures } from './TimelineFigures'
import type { AuraKey } from './timelineModel'
import { aurasAt } from './timelineModel'
import {
  Disclosure,
  focusSx,
  numSx,
  quickSx,
  Segmented,
  tokens,
  type,
} from './ui'
import {
  energyShownSim,
  useEnergyShown,
  useEnergyTimeline,
} from './useEnergyTimeline'
import type { TeamOptUpdate } from './useTeamOpt'
import { kqmRotationView, useTeamOpt } from './useTeamOpt'

/**
 * "Write rotation": the rotation as players write it ("Zibai E N1 E N4 Q …"), turned into each
 * member's attacks and hits by playing it frame by frame (`simulateRotation`), with the buffs on
 * for the hits they cover. The page writes it inline; this gives the writer dialog (timeline, frame
 * data, opener) and the Undo toast both use.
 */

/** A Burst among actions or their fallbacks, at any depth ("E?/Q", "[E? N1 : Q]", "[Q N1]?/[E? N2 : Q]") */
const hasBurst = (actions: readonly RotationAction[]): boolean =>
  actions.some((a) => a.kind === 'burst' || hasBurst(a.otherwise ?? []))

export function useRotationWriter({
  teamId,
  members,
  setTeamOpt,
  teamData,
  kqm,
  kqmBuilds,
  kqmBuffs,
  kqmOverrides,
  searchButton,
}: {
  teamId: string
  members: TeamOptMember[]
  setTeamOpt: (update: TeamOptUpdate) => void
  /** The team's data: the names of what the timeline follows */
  teamData?: TeamData
  /**
   * KQM theorycrafting's settings for the preview, including its constellations and weapon locks.
   */
  kqm?: TeamOptKqm
  /** With KQM: the shown result's builds, whose weapon and set effects the preview plays */
  kqmBuilds?: Partial<Record<CharacterKey, KqmBuild>>
  /**
   * With KQM: the shown result's buffs (its builds' weapon and set effects, as KQM counts them):
   * the timeline lists those it does not time (Disenchantment's, on by rule) as on all rotation
   */
  kqmBuffs?: TeamBuff[]
  /** With KQM: the shown result's builds as team data (what each buff gives on the timeline) */
  kqmOverrides?: TeamDataOverrides
  /** A rotation search's button beside the rotation box, from its text (it may replace it) */
  searchButton?: SearchButton
}) {
  const { t, i18n } = useTranslation('page_team')
  const database = useDatabase()
  // (whether the writer is open: kept apart from the page, so opening it draws the writer alone)
  const openStore = useMemo(() => writerOpenStore(), [])
  // what using a rotation replaced: undone for a few seconds, while the attacks are unchanged
  const [undo, setUndo] = useState<WriterUndo>()
  // (a rotation played again by itself: what changed, said in the toast instead)
  const [replayed, setReplayed] = useState<{
    message: string
    detail: string
  }>()
  // (each new toast: its time left starts again)
  const [toast, setToast] = useState(0)
  const setApplied = useCallback((next: WriterUndo | undefined) => {
    setReplayed(undefined)
    setUndo(next)
    if (next) setToast((n) => n + 1)
  }, [])
  // A member's own constellation changed (or a TC build's): the written rotation is played again
  // at the new ones and used, as it would have been written with them (Zibai's C1 fifth Stride),
  // and the toast says what changed
  const { gender } = useDBMeta()
  // (the tab's: the members' own constellations, or KQM's)
  const ownTeam = useSimTeam(members, kqm)
  const names = useMemberNames(members)
  const rid = rotationIdOf(teamId, kqm)
  const appliedText = useAppliedRotation(rid)
  const { opener, timing, frameData } = useRotationSettings(rid)
  const consSig = JSON.stringify(ownTeam.constellations)
  // (another tab's rotation: what was said about this one's goes)
  useEffect(() => setApplied(undefined), [rid, setApplied])
  const isKqm = !!kqm
  // biome-ignore lint/correctness/useExhaustiveDependencies: replay only when the applied rotation or constellations change.
  useEffect(() => {
    const key = consKey(rid)
    if (!appliedText.trim()) return
    const stored = readStored(database, key)
    // Replay older imports once, provided the saved attack list has never been edited.
    const legacyImport = () => {
      if (isKqm || !database.teams.get(teamId)?.importedFrom) return false
      const played = readStored(database, playedKey(rid))
      return (
        !!played &&
        !played.startsWith(timedGearPrintPrefix) &&
        readStored(database, manualAttacksKey(rid)) !== '1' &&
        !editedByHand(database, teamId)
      )
    }
    if (legacyImport()) {
      const id = setTimeout(() => {
        if (legacyImport())
          void applySavedRotationAsync(database, teamId, { i18n, gender })
      }, 0)
      return () => clearTimeout(id)
    }
    // (one used before this was kept: taken as used at these constellations)
    if (stored === null) {
      writeStored(database, key, consSig)
      return
    }
    if (stored === consSig) {
      // (a copy at the same constellations: nothing to say)
      writeStored(database, copiedKey(rid), null)
      return
    }
    // (marked as played at these only once it is: a render before then cancels and starts over)
    let cancelled = false
    const id = setTimeout(async () => {
      const savedBefore = database.teams.get(teamId)?.teamOpt
      const before =
        savedBefore && (kqm ? kqmRotationView(savedBefore) : savedBefore)
      const beforeAttacks = before?.attacks ?? {}
      const beforeTime = before?.rotationTime
      let result: WrittenRotation | undefined
      try {
        result = await simulateWrittenAsync(
          {
            kqm: isKqm,
            text: appliedText,
            opener,
            timing,
            frameData,
            team: ownTeam,
            names,
            members,
            database,
            teamId,
            gender,
            openerWarning: (warning) => warning,
            burstEvery: tabBurstEvery(database, teamId, isKqm),
          },
          () => cancelled
        )
      } catch {
        if (!cancelled) writeStored(database, key, consSig)
        return
      }
      if (cancelled) return
      writeStored(database, key, consSig)
      if (!result?.sim) return
      const next = applyWritten({
        database,
        teamId,
        members,
        setTeamOpt,
        result,
        text: appliedText,
        opener,
        timing,
        frameData,
        kqm: isKqm,
        constellations: ownTeam.constellations,
      })
      if (!next) return
      const saved = database.teams.get(teamId)?.teamOpt
      const after = saved && (kqm ? kqmRotationView(saved) : saved)
      const was = JSON.parse(stored) as Record<string, number>
      const changedCons = members
        .map((m) => m.characterKey)
        .filter((k) => (was[k] ?? 0) !== (ownTeam.constellations[k] ?? 0))
        .map(
          (k) =>
            `${names.find((n) => n.characterKey === k)?.name ?? k} C${was[k] ?? 0}→C${ownTeam.constellations[k] ?? 0}`
        )
      const changes: string[] = []
      const attackChanges: string[] = []
      const fmt = (v: number | undefined) =>
        v === undefined ? '–' : `${Math.round(v * 10) / 10} s`
      if (Math.abs((beforeTime ?? 0) - (after?.rotationTime ?? 0)) > 0.05)
        changes.push(`${fmt(beforeTime)} → ${fmt(after?.rotationTime)}`)
      for (const m of members) {
        const a = beforeAttacks[m.characterKey]?.length ?? 0
        const b = after?.attacks?.[m.characterKey]?.length ?? 0
        if (a !== b)
          attackChanges.push(
            t('teamOpt.writer.replayedAttack', {
              defaultValue: '{{name}} {{from}} → {{to}}',
              name:
                names.find((n) => n.characterKey === m.characterKey)?.name ??
                m.characterKey,
              from: a,
              to: b,
            })
          )
      }
      if (attackChanges.length)
        changes.push(
          t('teamOpt.writer.replayedAttacks', {
            defaultValue: 'Attacks: {{changes}}',
            changes: attackChanges.join(' · '),
          })
        )
      const sameAttacks =
        JSON.stringify(beforeAttacks) === JSON.stringify(after?.attacks ?? {})
      if (sameAttacks && !changes.length) return
      setUndo(next)
      setToast((n) => n + 1)
      const changed = changes.length
        ? changes.join(' · ')
        : t('teamOpt.writer.replayedHits', 'its hits changed')
      // (the KQM tab's copy of Team optimize's rotation, played at KQM's constellations the first
      // time: nothing was changed by the user)
      const copied = readStored(database, copiedKey(rid)) !== null
      writeStored(database, copiedKey(rid), null)
      setReplayed({
        message: copied
          ? isKqm
            ? t(
                'teamOpt.writer.copiedKqm',
                'Rotation copied from Team optimize, played at the KQM constellations'
              )
            : t(
                'teamOpt.writer.copiedFromKqm',
                'Rotation copied from KQM Theorycrafting, played at your constellations'
              )
          : t('teamOpt.writer.replayedConsShort', {
              defaultValue: '{{cons}}: rotation played again',
              cons: changedCons.join(', '),
            }),
        detail: changed,
      })
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
    // (the rest read as they are when the constellations change)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isKqm, consSig, appliedText, rid])
  // The Burst cadence its runs play changed (Automatic ER measures it once the rotation is used):
  // the saved attacks are played again with it, as the preview shows
  const tabTeam = useTeam(teamId)
  const tabTeamOpt = tabTeam?.teamOpt
  const cadence = cadencePrint(
    isKqm ? kqmBurstEvery(tabTeamOpt?.kqm) : teamBurstEvery(tabTeamOpt)
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: replay only when the cadence or the applied rotation change.
  useEffect(() => {
    const id = setTimeout(() => {
      const needed = cadenceReplay(database, teamId, isKqm)
      if (needed === 'record') writeStored(database, cadenceKey(rid), cadence)
      else if (needed === 'replay')
        void applySavedRotationAsync(database, teamId, {
          kqm: isKqm,
          i18n,
          gender,
        })
    }, 0)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isKqm, cadence, appliedText, rid])
  // The enemy's reactions changed (whether it can be frozen, its innate aura): the saved attacks
  // are played again on it, as the preview shows
  const enemy = enemyPrint(tabTeam, isKqm)
  // biome-ignore lint/correctness/useExhaustiveDependencies: replay only when the enemy or the applied rotation change.
  useEffect(() => {
    const id = setTimeout(() => {
      const needed = enemyReplay(database, teamId, isKqm)
      if (needed === 'record') writeStored(database, enemyKey(rid), enemy)
      else if (needed === 'replay')
        void applySavedRotationAsync(database, teamId, {
          kqm: isKqm,
          i18n,
          gender,
        })
    }, 0)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isKqm, enemy, appliedText, rid])
  const undoNow = () => {
    if (!undo) return
    if (JSON.stringify(scopeAttacks(database, teamId, undo.kqm)) === undo.after)
      restoreWriterUndo(database, teamId, undo)
    setUndo(undefined)
  }
  const element = (
    <>
      <WriterHost
        store={openStore}
        teamId={teamId}
        members={members}
        teamData={teamData}
        kqm={kqm}
        kqmBuilds={kqmBuilds}
        kqmBuffs={kqmBuffs}
        kqmOverrides={kqmOverrides}
        searchButton={searchButton}
        setTeamOpt={setTeamOpt}
        onApplied={setApplied}
      />
      <Toast
        open={!!undo}
        onClose={() => setApplied(undefined)}
        duration={replayed || undo?.handEdits ? 15000 : 10000}
        id={toast}
        sx={{ bottom: { xs: aboveBottomBar(8), sm: aboveBottomBar(24) } }}
        icon={<PlaylistAddCheckRoundedIcon />}
        message={
          replayed?.message ??
          (undo?.replaced
            ? t('teamOpt.writer.replaced', 'Rotation replaced')
            : t('teamOpt.writer.appliedToast', 'Rotation added'))
        }
        detail={
          replayed?.detail ??
          (undo?.handEdits &&
            t(
              'teamOpt.writer.handEditsReplaced',
              'Your changes to its attacks were replaced.'
            ))
        }
        actions={
          // (played again for new constellations: nothing to undo, the old attacks are for
          // constellations the team no longer has)
          !replayed && (
            <Button size="small" color="inherit" onClick={undoNow}>
              {t('teamOpt.rotation.undo', 'Undo')}
            </Button>
          )
        }
      />
    </>
  )
  return {
    /** Whether the writer is open (`useWriterOpen` to follow it) */
    openStore,
    openWriter: openStore.open,
    /** Opens the writer with a template in its boxes (used once the player applies it) */
    openTemplate: openStore.openTemplate,
    onApplied: setApplied,
    element,
    /** The tab's saved rotation (`rotationIdOf`) */
    rid,
  }
}

export type RotationWriterHandle = ReturnType<typeof useRotationWriter>

/** Whether a writer is open, as a store: the page does not draw again when it opens or closes */
function writerOpenStore() {
  let open = false
  let template: RotationTemplate | undefined
  const listeners = new Set<() => void>()
  const set = (next: boolean) => {
    if (next === open) return
    open = next
    for (const l of listeners) l()
  }
  return {
    get: () => open,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    open: () => {
      template = undefined
      set(true)
    },
    openTemplate: (next: RotationTemplate) => {
      template = next
      set(true)
    },
    /** The template it was opened with (until it closes) */
    takeTemplate: () => template,
    close: () => {
      template = undefined
      set(false)
    },
  }
}

type WriterOpenStore = ReturnType<typeof writerOpenStore>

/** Whether the writer is open (drawn again when it opens or closes, not the page around it) */
export function useWriterOpen(writer: Pick<RotationWriterHandle, 'openStore'>) {
  return useSyncExternalStore(writer.openStore.subscribe, writer.openStore.get)
}

/** `useRotationWriter`'s search button, drawn from the rotation being written */
export type SearchButton = (rotation: {
  text: string
  names: RotationMember[]
  setText: (text: string) => void
  /** The opener written, and with `counted` counted as the first rotation */
  setOpener: (opener: string, counted?: boolean) => void
  close: () => void
  saved: {
    opener: string
    timing: RotationTimingSettings
    frameData: FrameData
  }
}) => ReactNode

/** The writer window, drawn while its store says it is open */
function WriterHost({
  store,
  ...props
}: { store: WriterOpenStore } & Omit<
  Parameters<typeof WriterModal>[0],
  'onClose' | 'takeTemplate'
>) {
  const open = useSyncExternalStore(store.subscribe, store.get)
  return open ? (
    <WriterModal
      {...props}
      takeTemplate={store.takeTemplate}
      onClose={store.close}
    />
  ) : null
}

/**
 * `value` for playing the rotation: at once while a play is quick, once typing pauses when it is
 * slow (`playMs`, the last play's time: a heavy team's play blocks the page for a few hundred ms,
 * too long to run on every key)
 */
function useSettled<T>(value: T, playMs: { current: number }) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(
      () => startTransition(() => setSettled(value)),
      playMs.current > 50 ? 250 : 0
    )
    return () => clearTimeout(timer)
  }, [value, playMs])
  return settled
}

/**
 * Opens the writer dialog for the rotation written inline: its timeline, frame data and opener
 * (shown once there is a rotation text; reads the saved text itself, so typing re-renders only it)
 */
export function RotationConfigureButton({
  writer,
  disabled,
}: {
  writer: RotationWriterHandle
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const { edited } = useRotationSettings(writer.rid)
  // (shown before a rotation is written too: the writer is where one is written)
  return (
    <Tooltip
      arrow
      title={
        edited
          ? t(
              'teamOpt.writer.configureEditedTip',
              'Write the rotation and see its timeline, frame data and opener. The dot: it has a first-rotation opener, or timing or frame data you changed.'
            )
          : t(
              'teamOpt.writer.configureTip',
              'Write the rotation and see its timeline, frame data and opener'
            )
      }
    >
      <span>
        <Button
          size="small"
          variant="outlined"
          color="inherit"
          startIcon={<TuneIcon />}
          onClick={writer.openWriter}
          disabled={disabled}
          sx={{
            height: 30,
            color: 'text.primary',
            borderColor: tokens.hairlineStrong,
            bgcolor: alpha(giTokens.parchment, 0.03),
            whiteSpace: 'nowrap',
            fontSize: 13,
            fontWeight: 600,
            px: 1.25,
            ...quickSx,
            ...focusSx,
            '&:hover': {
              borderColor: alpha(giTokens.parchment, 0.3),
              bgcolor: alpha(giTokens.parchment, 0.06),
            },
            '& .MuiButton-startIcon': { mr: 0.625 },
            '& .MuiButton-startIcon svg': {
              fontSize: 16,
              color: giTokens.gold,
            },
          }}
        >
          {t('teamOpt.writer.configure', 'Write rotation')}
          {edited && (
            <Box
              component="span"
              role="img"
              aria-label={t(
                'teamOpt.timing.edited',
                'Opener, timing or frame data edited'
              )}
              sx={{
                ml: 0.75,
                width: 6,
                height: 6,
                borderRadius: '50%',
                bgcolor: 'primary.main',
              }}
            />
          )}
        </Button>
      </span>
    </Tooltip>
  )
}

/** Inserts an action word at the cursor, spaced from its neighbours */
export function insertWord(
  el: HTMLTextAreaElement | null,
  text: string,
  word: string,
  setText: (value: string) => void
) {
  const start = el?.selectionStart ?? text.length
  const end = el?.selectionEnd ?? text.length
  const before = text.slice(0, start)
  const after = text.slice(end)
  const pad = before && !/\s$/.test(before) ? ' ' : ''
  const tail = after && !/^\s/.test(after) ? ' ' : ''
  setText(`${before}${pad}${word}${tail}${after}`)
  const caret = before.length + pad.length + word.length + tail.length
  requestAnimationFrame(() => {
    el?.focus()
    el?.setSelectionRange(caret, caret)
  })
}

const noop = () => undefined

function WriterModal({
  teamId,
  members,
  teamData,
  kqm,
  kqmBuilds,
  kqmBuffs,
  kqmOverrides,
  searchButton,
  setTeamOpt,
  onClose,
  onApplied,
  takeTemplate,
}: {
  teamId: string
  members: TeamOptMember[]
  teamData: TeamData | undefined
  kqm: TeamOptKqm | undefined
  kqmBuilds: Partial<Record<CharacterKey, KqmBuild>> | undefined
  kqmBuffs: TeamBuff[] | undefined
  kqmOverrides: TeamDataOverrides | undefined
  searchButton: SearchButton | undefined
  setTeamOpt: (update: TeamOptUpdate) => void
  onClose: () => void
  onApplied: (undo: WriterUndo) => void
  /** The template it opens with, if any */
  takeTemplate?: () => RotationTemplate | undefined
}) {
  const simText = useSimText()
  const { t, i18n } = useTranslation(['page_team', 'charNames_gen'])
  // "19.8" in English, "19,8" in Italian
  const dec1 = (n: number) =>
    n.toLocaleString(i18n?.language, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })
  const database = useDatabase()
  const { gender } = useDBMeta()
  // (a member's Burst cadence set by hand from its chip: the tab's ER calculator's, as its panel sets)
  const writerTeam = useTeam(teamId)
  const savedCalculator = kqm
    ? kqm.energyCalculator
    : writerTeam?.teamOpt?.energyCalculator
  const [cadenceMenu, setCadenceMenu] = useState<{
    key: CharacterKey
    anchor: HTMLElement
  }>()
  const cadenceLabel = (every: number) =>
    every <= 0
      ? t('teamOpt.kqm.calc.unused', 'Unused')
      : every === 1
        ? t('teamOpt.kqm.calc.burstEvery1', 'Every')
        : every === 2
          ? t('teamOpt.kqm.calc.burstEvery2', 'Every 2nd')
          : every === 3
            ? t('teamOpt.kqm.calc.burstEvery3', 'Every 3rd')
            : t('teamOpt.kqm.calc.burstEveryN', {
                defaultValue: 'Every {{n}}th',
                n: every,
              })
  const setCadence = (key: CharacterKey, every: number | undefined) =>
    setTeamOpt((draft) => {
      const calculator = kqm
        ? draft.kqm?.energyCalculator
        : draft.energyCalculator
      const member = calculator?.members[key]
      if (!calculator || !member) return
      const next =
        every === undefined
          ? {
              ...calculator,
              members: {
                ...calculator.members,
                [key]: {
                  ...member,
                  edited: member.edited?.filter((f) => f !== 'burstEvery'),
                },
              },
            }
          : withScenarioBurstEvery(calculator, { [key]: every }, true)
      return kqm
        ? { ...draft, kqm: { ...draft.kqm!, energyCalculator: next } }
        : { ...draft, energyCalculator: next }
    })
  // the rotation in use, and a draft typed since (kept when the writer is closed without using it):
  // the tab's own (Team optimize's, or KQM's)
  const rid = rotationIdOf(teamId, kqm)
  const { applied, text, setText, isDraft: changed } = useRotationText(rid)
  // (what was typed is saved with the team once the writer closes)
  useEffect(() => saveDrafts, [])
  const savedOpener = useStored(openerKey(rid)) ?? ''
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const openerRef = useRef<HTMLTextAreaElement | null>(null)
  // (the last play's time: a slow one waits for typing to pause)
  const playMs = useRef(0)
  const deferred = useSettled(text, playMs)
  const names = useMemberNames(members)
  const memberKeys = useMemo(
    () => members.map((m) => m.characterKey),
    [members]
  )
  const templates = useMemo(() => templatesForTeam(memberKeys), [memberKeys])
  const [startTemplate] = useState(() => takeTemplate?.())
  const [openerText, setOpenerState] = useState(() =>
    startTemplate
      ? templateText(startTemplate.opener ?? '', names)
      : (readStored(database, openerDraftKey(rid)) ??
        readStored(database, openerKey(rid)) ??
        '')
  )
  const setOpenerText = useCallback(
    (value: string) => {
      setOpenerState(value)
      writeStored(
        database,
        openerDraftKey(rid),
        value === (readStored(database, openerKey(rid)) ?? '') ? null : value
      )
    },
    [database, rid]
  )
  const deferredOpener = useSettled(openerText, playMs)
  const [openerShown, setOpenerShown] = useState(() => !!openerText.trim())
  const isDraft = changed || (openerShown ? openerText : '') !== savedOpener
  const revert = () => {
    setText(applied)
    setOpenerText(savedOpener)
    setOpenerShown(!!savedOpener.trim())
  }
  const pickTemplate = (template: RotationTemplate) => {
    setText(templateText(template.text, names))
    setOpenerText(templateText(template.opener ?? '', names))
    setOpenerShown(!!template.opener)
  }
  // (a template chosen on the start screen: its rotation is the draft, used once it is applied)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the writer opens with it
  useEffect(() => {
    if (!startTemplate) return
    setText(templateText(startTemplate.text, names))
    setOpenerText(templateText(startTemplate.opener ?? '', names))
  }, [])
  // the box the quick row inserts into: the one typed in last
  const [target, setTarget] = useState<'loop' | 'opener'>('loop')
  const insert = (word: string) =>
    target === 'opener' && openerShown
      ? insertWord(openerRef.current, openerText, word, setOpenerText)
      : insertWord(inputRef.current, text, word, setText)
  const [syntaxOpen, setSyntaxOpen] = useState(false)
  const [timing, setTiming] = useState(() =>
    parseTiming(readStored(database, timingKey(rid)))
  )
  const deferredTiming = useDeferredValue(timing)
  const [frameData, setFrameData] = useState(() =>
    parseFrameData(readStored(database, frameDataKey))
  )
  const deferredFrameData = useDeferredValue(frameData)
  const [timingOpen, setTimingOpen] = useState(
    () => localStorage.getItem(timingOpenKey) === 'on'
  )
  const [inspectorTab, setInspectorTab] = useState<'steps' | 'characters'>(
    'steps'
  )
  const [selectedStep, setSelectedStep] = useState<number>()
  const toggleTiming = (force?: boolean) => {
    const next = force ?? !timingOpen
    if (next === timingOpen) return
    localStorage.setItem(timingOpenKey, next ? 'on' : '')
    setTimingOpen(next)
    // (narrow screens: the panel is under the previews, so bring it into view)
    if (next && window.matchMedia('(max-width: 899.95px)').matches)
      requestAnimationFrame(() =>
        document
          .getElementById('rotation-timing')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      )
  }
  const keys = members.map((m) => m.characterKey)

  const team = useSimTeam(members, kqm, kqmBuilds)
  const sacHolders = useMemo(
    () =>
      team.members.filter((key) => isSacrificialWeapon(team.gear[key]?.weapon)),
    [team]
  )
  // (the attacks a rotation leaves are the tab's: at the members' own constellations, or KQM's
  // without the shown builds' gear)
  const ownTeam = useSimTeam(members, kqm)
  const figures = !kqm
  // each member's own frame data for every action (shown as the defaults), once the panel opens
  const frameDefaults = useMemo(
    () =>
      timingOpen
        ? Object.fromEntries(
            team.members.map((m) => [m, actionFrameDefaults(team, m)])
          )
        : {},
    [team, timingOpen]
  )

  // (using the rotation closes the writer: the team it changes is not played again before that)
  const closing = useRef(false)
  const lastResult = useRef<ReturnType<typeof simulateWritten>>(undefined)
  const isKqm = !!kqm
  // (Automatic ER's Burst cadence, as its runs play it: the applied rotation's, or the draft's once
  // "Refresh ER" works it out; until then the draft plays as written)
  const savedSettings = useRotationSettings(rid)
  const draftEnergy = useDraftEnergy({
    teamId,
    members,
    names,
    kqm,
    ownTeam,
    draft: {
      text: deferred,
      opener: deferredOpener,
      timing: deferredTiming,
      frameData: deferredFrameData,
    },
    applied: {
      text: applied,
      opener: savedOpener,
      timing: savedSettings.timing,
      frameData: savedSettings.frameData,
    },
  })
  // ("Auto": the cadence worked out again for the rotation in use, as using it would)
  const pickCadence = (key: CharacterKey, every: number | undefined) => {
    setCadence(key, every)
    if (every !== undefined) return
    const rotation = {
      text: applied,
      opener: savedOpener,
      timing: savedSettings.timing,
      frameData: savedSettings.frameData,
    }
    void draftEnergy.workOut(rotation, `auto:${key}`).then((worked) => {
      if (!worked) return
      setTeamOpt((draft) =>
        kqm
          ? {
              ...draft,
              kqm: { ...draft.kqm!, energyCalculator: worked.calculator },
            }
          : { ...draft, energyCalculator: worked.calculator }
      )
    })
  }
  const burstKey = JSON.stringify(draftEnergy.burstEvery ?? {})
  const burstEvery = useMemo(
    () => JSON.parse(burstKey) as Partial<Record<CharacterKey, number>>,
    [burstKey]
  )
  // the window first: the rotation is played once it is open (a play blocks the page for a moment,
  // which would hold the window back and stall its opening)
  const [primed, setPrimed] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => startTransition(() => setPrimed(true)), 200)
    return () => clearTimeout(id)
  }, [])
  // (what the rotation is played with: the preview's, and the whole play's on the timeline)
  const playArgs = useMemo(
    () => ({
      kqm: isKqm,
      text: deferred,
      opener: deferredOpener,
      timing: deferredTiming,
      frameData: deferredFrameData,
      team,
      names,
      members,
      database,
      teamId,
      gender,
      auraTimeline: true,
      openerWarning: (warning: string) =>
        t('teamOpt.writer.openerWarning', {
          defaultValue: 'Opener: {{warning}}',
          warning,
        }),
      burstEvery,
    }),
    // (the members' constellations are read when the text changes)
    [
      isKqm,
      burstEvery,
      deferred,
      deferredTiming,
      deferredFrameData,
      deferredOpener,
      t,
      team,
      names,
      members,
      gender,
      database,
      teamId,
    ]
  )
  const [sacPreview, setSacPreview] = useState<{
    args: typeof playArgs
    result: ReturnType<typeof simulateWritten>
  }>()
  useEffect(() => {
    if (!primed || !sacHolders.length || closing.current) return undefined
    let cancelled = false
    const start = performance.now()
    void simulateWrittenAsync(playArgs, () => cancelled || closing.current)
      .then((played) => {
        if (cancelled || closing.current) return
        playMs.current = performance.now() - start
        lastResult.current = played
        startTransition(() => setSacPreview({ args: playArgs, result: played }))
      })
      .catch(() => {
        if (!cancelled) setSacPreview({ args: playArgs, result: undefined })
      })
    return () => {
      cancelled = true
    }
  }, [primed, playArgs, sacHolders])
  const basicResult = useMemo(() => {
    if (!primed || sacHolders.length) return undefined
    if (closing.current && lastResult.current) return lastResult.current
    const start = performance.now()
    const played = simulateWritten(playArgs)
    playMs.current = performance.now() - start
    lastResult.current = played
    return played
  }, [primed, playArgs, sacHolders])
  const result = sacHolders.length ? sacPreview?.result : basicResult
  // (the ER calculator counts a cadence per counted rotation, an opener counted from the start one
  // of them: its Burst chips say it in the written rotation's copies)
  const copyShare = writtenCopyShare(
    deferredTiming,
    !!result?.rotation?.opener?.length
  )
  const [sacView, setSacView] = useState<'used' | 'skipped'>()
  const [sacEnergyOpen, setSacEnergyOpen] = useState(false)
  // The steady pace's timeline: every rotation played (the opener before them), the counted ones
  // marked, so that waits show where they happen. The whole play is played in a task of its own
  // after the preview's (never both in one), and is never counted (a single sample: what the
  // timeline shows of the others too)
  const [whole, setWhole] = useState<ReturnType<typeof simulateWritten>>()
  const repeating = !!result?.counted && result.fromStart === undefined
  useEffect(() => {
    if (!repeating || !primed) return undefined
    const id = setTimeout(() => {
      if (closing.current) return
      const played = simulateWritten({
        ...playArgs,
        repeats: STEADY_REPEATS,
        keep: 'play',
        samples: 1,
        timelineOnly: true,
      })
      startTransition(() => setWhole(played))
    }, 0)
    return () => clearTimeout(id)
  }, [repeating, primed, playArgs])
  const wholeShown = repeating && !!whole?.sim
  const shown = wholeShown ? whole : result
  const countedSim = result?.counted?.sim ?? result?.sim
  const sacSummary = useMemo(() => {
    if (!countedSim || !sacHolders.length) return []
    const runs = countedSim.samples ?? [{ probability: 1, result: countedSim }]
    return sacHolders.flatMap((key) => {
      let used = 0
      let loops = 0
      for (const { probability, result } of runs) {
        const attempts = (result.optionalSkills ?? []).filter(
          (step) => step.characterKey === key
        )
        loops +=
          probability * new Set(attempts.map((step) => step.rotationStart)).size
        used +=
          probability *
          new Set(
            attempts
              .filter((step) => step.played)
              .map((step) => step.rotationStart)
          ).size
      }
      return loops > 0
        ? [{ key, percent: Math.round((used / loops) * 100) }]
        : []
    })
  }, [countedSim, sacHolders])
  const examples = useMemo(() => {
    const out: Partial<Record<'used' | 'skipped', typeof shownSim>> = {}
    const shownSim = result?.sim
    if (!shownSim || !sacSummary.length) return out
    for (const { result: sample } of shownSim.samples ?? [
      { result: shownSim },
    ]) {
      const attempts = (sample.optionalSkills ?? []).filter((step) =>
        sacHolders.includes(step.characterKey)
      )
      if (attempts.length)
        out[attempts.some((step) => step.played) ? 'used' : 'skipped'] ??=
          sample
    }
    return out
  }, [result, sacSummary, sacHolders])
  // with the ER calculator's timed method, Energy shown: the play from the start at each build's
  // ER, its Bursts waiting for their Energy (the last rotation of it, or all of it, as shown)
  const [energyOn, setEnergyOn] = useEnergyShown()
  const {
    energy,
    available: energyAvailable,
    untimed: energyUntimed,
  } = useEnergyTimeline(teamId, primed ? playArgs : undefined, {
    primed,
    kqm,
    overrides: kqmOverrides,
    shown: energyOn,
    draft: draftEnergy.outOfDate ? 'stale' : draftEnergy.energy,
  })
  const energySim = useMemo(
    () => energyShownSim(energy, repeating, true),
    [energy, repeating]
  )
  const energyToggle = useMemo(
    () =>
      energyAvailable
        ? { on: energyOn, onChange: setEnergyOn, untimed: energyUntimed }
        : undefined,
    [energyAvailable, energyOn, setEnergyOn, energyUntimed]
  )
  // (a Sacrificial example asked for: that sample's play, its last rotation)
  const sacExample = sacView ? examples[sacView] : undefined
  const timelineSim = sacExample ?? energySim ?? shown?.sim
  const [sacEnergyPreview, setSacEnergyPreview] = useState<{
    args: typeof playArgs
    noReset?: Partial<Record<CharacterKey, number>>
    average?: Partial<Record<CharacterKey, number>>
  }>()
  const sacEnergy =
    sacEnergyPreview?.args === playArgs ? sacEnergyPreview : undefined
  useEffect(() => {
    if (
      !sacEnergyOpen ||
      !countedSim ||
      !sacSummary.length ||
      sacPreview?.args !== playArgs
    )
      return undefined
    const active = countedSim
    let cancelled = false
    const compare = async () => {
      const noReset = await simulateWrittenAsync(
        {
          ...playArgs,
          sacrificial: false,
          auraTimeline: false,
          timelineOnly: true,
        },
        () => cancelled
      )
      if (!noReset?.sim) return undefined
      const source = database.teams.get(teamId)?.teamOpt
      const saved = isKqm
        ? source?.kqm?.energyCalculator
        : source?.energyCalculator
      const rotations = result?.counted?.rotations ?? result?.fromStart ?? 1
      const weapons = Object.fromEntries(
        team.members.map((key) => [key, team.gear[key]?.weapon])
      )
      const refinements = Object.fromEntries(
        team.members.map((key) => [key, team.gear[key]?.refinement])
      )
      const sets = Object.fromEntries(
        team.members.map((key) => [key, team.gear[key]?.sets])
      )
      const estimate = async (sim: NonNullable<typeof countedSim>) => {
        const targets: Partial<Record<CharacterKey, number>> = {}
        const unavailable = new Set<CharacterKey>()
        const runs = sim.samples ?? [{ probability: 1, result: sim }]
        let frame = performance.now()
        for (const { probability, result: run } of runs) {
          if (performance.now() - frame >= 10) {
            await new Promise((resolve) => setTimeout(resolve, 0))
            if (cancelled) return {}
            frame = performance.now()
          }
          const seconds = run.frames / 60 / rotations
          if (seconds <= 0) return {}
          const { energy, trace } = trackedEnergyFromRotation(
            run,
            team.members,
            rotations,
            team.constellations,
            result?.fromStart === undefined
          )
          const calc = withRotationEnergy(
            {
              ...syncEnergyCalculator(
                team.members,
                saved,
                seconds,
                source?.onField ?? team.members[0],
                team.constellations
              ),
              rotationTime: seconds,
            },
            team.members,
            {
              ...energy,
              timeline: trace
                ? { rotation: { ...trace, cadence: playArgs.burstEvery } }
                : undefined,
            }
          )
          const current = calculateEnergyRecharge(
            team.members,
            calc,
            weapons,
            refinements,
            sets
          )
          for (const key of team.members) {
            const value = current.targets[key]
            if (value === undefined || !Number.isFinite(value)) {
              unavailable.add(key)
              continue
            }
            targets[key] = (targets[key] ?? 0) + probability * value
          }
        }
        for (const key of unavailable) delete targets[key]
        return targets
      }
      return {
        noReset: await estimate(noReset.counted?.sim ?? noReset.sim),
        average: await estimate(active),
      }
    }
    void compare()
      .then((scores) => {
        if (cancelled) return
        startTransition(() =>
          setSacEnergyPreview({ args: playArgs, ...scores })
        )
      })
      .catch(() => {
        if (!cancelled) setSacEnergyPreview({ args: playArgs })
      })
    return () => {
      cancelled = true
    }
  }, [
    sacEnergyOpen,
    countedSim,
    sacSummary,
    sacPreview,
    playArgs,
    database,
    teamId,
    isKqm,
    team,
    result,
  ])
  // the detailed timeline's window
  const [detailOpen, setDetailOpen] = useState(false)
  // (what both timelines, the writer's and the detailed window's, are given)
  const timelineProps = (
    rotation: NonNullable<typeof result>['rotation'],
    sim: NonNullable<NonNullable<typeof result>['sim']>
  ) => ({
    // (each the same object while nothing changes: the timeline is memoized)
    members: memberKeys,
    rotation,
    sim,
    edited: editedSteps,
    selected: selectedStep,
    teamData,
    // (on the KQM tab, the KQM builds' effects: never the members' own)
    buffs: figures ? teamBuffs : kqmBuffs,
    damage: timelineFigures.damage,
    measure,
    onHit: openHit,
    onSelect: selectStep,
    countedFrom:
      !sacExample && (wholeShown || (energySim && repeating))
        ? STEADY_REPEATS - STEADY_COUNTED
        : undefined,
    energy: energySim ? energy : undefined,
    energyToggle,
  })
  // the members' stats at the timeline's moment and what each buff up then gives: their own
  // builds; on the KQM tab the shown result's (none before a result)
  const [moment, setMoment] = useState<TimelineMoment>()
  const momentOn = figures || !!kqmOverrides
  const { stats: momentStats, effects: momentEffects } = useMomentFigures(
    teamId,
    moment,
    {
      enabled: momentOn,
      teamData,
      overrides: figures ? undefined : kqmOverrides,
    }
  )
  // (the members' own weapon and set effects: listed on the timeline, never on the KQM tab)
  const teamBuffs = useTeamBuffs(teamId, teamData)
  // the timeline's damage and stats: with the members' own builds; on the KQM tab the shown
  // result's (none before a result)
  const timelineFigures = useTimelineFigures(
    teamId,
    timelineSim,
    shown?.own,
    figures || !!kqmOverrides,
    figures ? undefined : kqmOverrides
  )
  // the play the result counts, every sample's hits with their damage: what the readout's DPS
  // figures measure
  const countedFigures = useTimelineFigures(
    teamId,
    result?.counted?.sim,
    result?.own,
    figures || !!kqmOverrides,
    figures ? undefined : kqmOverrides,
    { samples: true }
  )
  const countedPlay = result?.counted?.sim
  const countedDamage = countedFigures.damage
  const measure = useMemo(
    () =>
      countedPlay && countedDamage
        ? { sim: countedPlay, damage: countedDamage }
        : undefined,
    [countedPlay, countedDamage]
  )
  // a hit double-clicked on the timeline: its attack window, read only (as the KQM tab opens one)
  const [teamOpt] = useTeamOpt(teamId)
  const [openedHit, setOpenedHit] = useState<{
    hit: SimHit
    characterKey: CharacterKey
    attack: TeamOptAttack
    moment: { seconds: number; auras: AuraKey[] }
  }>()
  const openHit = useCallback(
    (hit: SimHit) => {
      const found = timelineFigures.attackOf?.(hit)
      const sim = timelineSim ?? result?.sim
      if (!found || !sim) return
      setOpenedHit({
        hit,
        characterKey: found.characterKey,
        attack: found.attack,
        moment: {
          seconds: (hit.t - sim.start) / 60,
          auras: aurasAt(sim, hit.t),
        },
      })
    },
    [timelineFigures, timelineSim, result]
  )
  // (the opened member's hits in play order: the window steps through them)
  const openedMember = openedHit?.characterKey
  const memberHits = useMemo(() => {
    const sim = timelineSim ?? result?.sim
    const attackOf = timelineFigures.attackOf
    if (!openedMember || !sim || !attackOf) return []
    return sim.hits
      .filter((h) => h.characterKey === openedMember && attackOf(h))
      .sort((a, b) => a.t - b.t)
  }, [openedMember, timelineSim, result, timelineFigures])
  const openedIndex = openedHit ? memberHits.indexOf(openedHit.hit) : -1
  const hitStepper =
    openedIndex < 0
      ? undefined
      : {
          index: openedIndex,
          total: memberHits.length,
          onPrev:
            openedIndex > 0
              ? () => openHit(memberHits[openedIndex - 1])
              : undefined,
          onNext:
            openedIndex < memberHits.length - 1
              ? () => openHit(memberHits[openedIndex + 1])
              : undefined,
        }
  // (a step's block: its timing opened; the latest toggle, which reads the panel's state)
  const toggleTimingRef = useRef(toggleTiming)
  toggleTimingRef.current = toggleTiming
  const selectStep = useCallback((i: number) => {
    setDetailOpen(false)
    setSelectedStep(i)
    setInspectorTab('steps')
    toggleTimingRef.current(true)
  }, [])
  const openDetail = useCallback(() => setDetailOpen(true), [])
  // a mode or stance's version of an action (Zibai's Spirit Steed's Stride) has its own frame data:
  // the versions this rotation played join each member's defaults
  const frameDefaultsWithVersions = useMemo(() => {
    const played = result?.sim?.actionData
    if (!played) return frameDefaults
    const out = { ...frameDefaults }
    for (const [member, data] of Object.entries(played))
      for (const [key, d] of Object.entries(data ?? {}))
        if (d.variant && out[member as CharacterKey])
          out[member as CharacterKey] = {
            ...out[member as CharacterKey],
            [key]: d,
          }
    return out
  }, [frameDefaults, result])
  const timingEdited =
    timing.swapFrames !== undefined ||
    keys.some((k) => Object.keys(frameData[k] ?? {}).length > 0) ||
    (!!result &&
      Object.keys(frameOverrides(result.rotation, timing.edits)).length > 0)
  const updateRotationsTiming = (next: RotationTimingSettings) => {
    if (
      next.rotations !== timing.rotations ||
      next.countOpener !== timing.countOpener
    ) {
      setWhole(undefined)
    }
    setTiming(next)
  }

  const seconds = result ? writtenSeconds(result) : undefined
  const waited = result ? writtenWaits(result) : undefined
  // (the waits have their own warning, above the timeline)
  const notes = useMemo(
    () => result?.sim?.notes.filter((n) => !n.startsWith('Waited ')) ?? [],
    [result]
  )
  const hadRotation = Object.values(scopeAttacks(database, teamId, !!kqm)).some(
    (a) => !!a?.length
  )
  // (changed since the preview's play, which waits for a pause on a heavy team: used as it is now)
  const stale =
    deferred !== text ||
    deferredOpener !== openerText ||
    deferredTiming !== timing ||
    deferredFrameData !== frameData ||
    (!!sacHolders.length && sacPreview?.args !== playArgs)
  const apply = () => {
    if (!result?.sim && !stale) return
    const applied =
      kqm || stale
        ? simulateWritten({
            kqm: !!kqm,
            text,
            opener: openerShown ? openerText : '',
            timing,
            frameData,
            team: ownTeam,
            names,
            members,
            database,
            teamId,
            gender,
            openerWarning: (warning) => warning,
          })
        : result
    if (!applied?.sim) return
    closing.current = true
    const undo = applyWritten({
      database,
      teamId,
      members,
      setTeamOpt,
      result: applied,
      text,
      opener: openerShown ? openerText : '',
      timing,
      frameData,
      kqm: !!kqm,
      constellations: ownTeam.constellations,
    })
    if (undo) onApplied(undo)
    onClose()
  }

  const editedSteps = useMemo(
    () =>
      new Set(
        Object.keys(
          result?.rotation ? frameOverrides(result.rotation, timing.edits) : {}
        ).map(Number)
      ),
    [result?.rotation, timing.edits]
  )
  const warnings = [
    ...new Set([...(result?.sim?.warnings ?? result?.rotation.warnings ?? [])]),
  ]

  return (
    <ModalWrapper
      open
      onClose={onClose}
      containerProps={{ maxWidth: 'xl' }}
      aria-labelledby="rotation-writer-title"
    >
      {/* (phones and tablets: the window scrolls as one; its footer stays at the bottom of the
          screen, so the card must not clip it) */}
      <CardThemed sx={{ overflow: { xs: 'visible', md: 'hidden' } }}>
        {/* title, rotations counted dropdown, the timing inspector's toggle, close */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 1,
            px: { xs: 2, sm: 2.5 },
            py: 1.5,
          }}
        >
          <Typography
            id="rotation-writer-title"
            component="h2"
            sx={{ flexGrow: 1, ...type.section }}
          >
            {t('teamOpt.writer.title', 'Write rotation')}{' '}
            <InfoTooltipInline
              title={t(
                'teamOpt.writer.subtitle',
                'Who acts and what they do, step by step. The timeline and hits follow as you type.'
              )}
            />
          </Typography>
          <RotationsDropdown
            timing={timing}
            hasOpener={openerShown && !!openerText.trim()}
            onChange={updateRotationsTiming}
            variant="outlined"
          />
          <Button
            size="small"
            color="inherit"
            variant="outlined"
            startIcon={<TuneIcon fontSize="small" />}
            onClick={() => toggleTiming()}
            aria-pressed={timingOpen}
            aria-controls="rotation-timing"
            sx={(theme) => ({
              borderColor: timingOpen
                ? alpha(theme.palette.primary.main, 0.6)
                : 'divider',
              color: timingOpen ? 'primary.main' : 'text.primary',
              bgcolor: timingOpen
                ? alpha(theme.palette.primary.main, 0.1)
                : 'transparent',
              whiteSpace: 'nowrap',
            })}
          >
            {t('teamOpt.frames.button', 'Frame data')}
            {timingEdited && (
              <Box
                component="span"
                title={t('teamOpt.timing.edited', 'Timing edited')}
                sx={{
                  ml: 0.75,
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  bgcolor: 'primary.main',
                }}
              />
            )}
          </Button>
          <IconButton
            onClick={onClose}
            aria-label={t('teamOpt.editor.close', 'Close')}
          >
            <CloseIcon />
          </IconButton>
        </Box>
        <Divider />
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: 'minmax(0, 1fr)',
              md: timingOpen ? 'minmax(0, 1fr) 420px' : 'minmax(0, 1fr)',
            },
            minHeight: 0,
            // (a phone in landscape: one column, the window scrolls, not each column in its 76%)
            [`@media ${SHORT_SCREEN}`]: {
              gridTemplateColumns: 'minmax(0, 1fr)',
            },
          }}
        >
          <Box
            sx={{
              p: { xs: 1.5, sm: 3 },
              display: 'flex',
              flexDirection: 'column',
              minWidth: 0,
              maxHeight: { md: '80vh' },
              overflowY: { md: 'auto' },
              // (the column scrolls: its parts keep their height. Shrunk, the timeline's box went
              // to 0 on a laptop at 100% zoom and the hit cards covered the chart)
              '& > *': { flexShrink: 0 },
              [`@media ${SHORT_SCREEN}`]: {
                maxHeight: 'none',
                overflowY: 'visible',
              },
            }}
          >
            {/* the rotation and its first-rotation-only opener: one code panel, the quick row under
                both (it inserts into the box typed in last) */}
            <WriterSection first>
              <Box
                sx={{
                  borderRadius: tokens.radius.panel,
                  bgcolor: tokens.inset,
                  border: tokensHairline,
                  overflow: 'hidden',
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1,
                    p: { xs: 1.25, sm: 1.75 },
                    pb: { xs: 1.25, sm: 1.5 },
                  }}
                >
                  <EditorHead
                    label={
                      isDraft
                        ? t('teamOpt.writer.rotationDraft', 'Rotation draft')
                        : t('teamOpt.writer.loop', 'Rotation')
                    }
                    aside={
                      <>
                        {isDraft && (
                          <Button
                            size="small"
                            color="inherit"
                            onClick={revert}
                            sx={{
                              color: 'text.secondary',
                              whiteSpace: 'nowrap',
                              fontSize: 12.5,
                            }}
                          >
                            {t('teamOpt.writer.discardDraft', 'Discard draft')}
                          </Button>
                        )}
                        {searchButton?.({
                          text,
                          names,
                          setText,
                          setOpener: (value, counted) => {
                            setOpenerText(value)
                            setOpenerShown(!!value.trim())
                            if (counted && !timing.countOpener)
                              updateRotationsTiming({
                                ...timing,
                                countOpener: true,
                              })
                          },
                          close: onClose,
                          saved: {
                            opener: openerShown ? openerText : '',
                            timing,
                            frameData,
                          },
                        })}
                        <TemplatesButton
                          templates={templates}
                          team={memberKeys}
                          onPick={pickTemplate}
                          onStarter={() => {
                            setText(
                              starterRotation(names, templates[0]?.characterKey)
                            )
                            setOpenerText('')
                            setOpenerShown(false)
                          }}
                        />
                        <Button
                          size="small"
                          color="inherit"
                          aria-expanded={syntaxOpen}
                          aria-controls="rotation-syntax"
                          onClick={() => setSyntaxOpen((open) => !open)}
                          sx={(theme) => ({
                            fontSize: 12.5,
                            whiteSpace: 'nowrap',
                            color: syntaxOpen
                              ? 'primary.main'
                              : 'text.secondary',
                            bgcolor: syntaxOpen
                              ? alpha(theme.palette.primary.main, 0.1)
                              : 'transparent',
                          })}
                        >
                          {t('teamOpt.writer.syntaxTitle', 'How to write it')}
                        </Button>
                      </>
                    }
                  />
                  <RotationCode
                    autoFocus
                    value={text}
                    onChange={setText}
                    names={names}
                    label={t('teamOpt.writer.loop', 'Rotation')}
                    placeholder={exampleRotation(names.map((n) => n.name))}
                    inputRef={inputRef}
                    active={target === 'loop'}
                    onFocus={() => setTarget('loop')}
                  />
                  {openerShown && (
                    <>
                      <EditorHead
                        sx={{ mt: 1 }}
                        label={t(
                          'teamOpt.writer.opener',
                          'First rotation only'
                        )}
                        info={t('teamOpt.writer.openerTip', {
                          defaultValue:
                            'Write a different first rotation for setup or a 0 Energy start. Automatic ER checks mandatory Bursts at their written cast time. Use Q? to make a Burst optional, or Q/N1 to give it a fallback. With From the start timing, turn on Counted to include the opener in rotation damage.',
                          ...STEADY_RANGE,
                        })}
                        aside={
                          <>
                            {/* (counted from the start: the first rotation, or a setup before the start) */}
                            {firstRotations(timing) !== undefined && (
                              <Tooltip
                                title={t(
                                  'teamOpt.writer.openerCountedTip',
                                  'Off (default): played before the start as a setup and not counted. Its cooldowns, summons and auras carry into the rotations. On: it is the first rotation, and counted.'
                                )}
                              >
                                <Box
                                  component="label"
                                  sx={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 0.25,
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap',
                                    color: 'text.secondary',
                                    fontSize: 12.5,
                                  }}
                                >
                                  <Checkbox
                                    size="small"
                                    checked={!!timing.countOpener}
                                    onChange={(_, checked) => {
                                      const { countOpener: _count, ...rest } =
                                        timing
                                      setTiming(
                                        checked
                                          ? { ...rest, countOpener: true }
                                          : rest
                                      )
                                    }}
                                    sx={{ p: 0.5 }}
                                  />
                                  {t('teamOpt.writer.openerCounted', 'Counted')}
                                </Box>
                              </Tooltip>
                            )}
                            <Tooltip
                              title={t('teamOpt.writer.removeOpener', 'Remove')}
                            >
                              <IconButton
                                size="small"
                                aria-label={t(
                                  'teamOpt.writer.removeOpener',
                                  'Remove'
                                )}
                                onClick={() => {
                                  setOpenerShown(false)
                                  setOpenerText('')
                                  setTarget('loop')
                                }}
                                sx={{ color: 'text.secondary' }}
                              >
                                <CloseIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            </Tooltip>
                          </>
                        }
                      />
                      <RotationCode
                        minRows={1}
                        value={openerText}
                        onChange={setOpenerText}
                        names={names}
                        label={t(
                          'teamOpt.writer.opener',
                          'First rotation only'
                        )}
                        placeholder={exampleRotation(names.map((n) => n.name))}
                        inputRef={openerRef}
                        active={target === 'opener'}
                        onFocus={() => setTarget('opener')}
                      />
                    </>
                  )}
                </Box>
                <WriterQuickRow
                  bar
                  members={members}
                  constellations={ownTeam.constellations}
                  onInsert={insert}
                  sacrificial={sacHolders}
                  into={
                    openerShown
                      ? target === 'opener'
                        ? t('teamOpt.writer.opener', 'First rotation only')
                        : t('teamOpt.writer.loop', 'Rotation')
                      : undefined
                  }
                  trailing={
                    !openerShown && (
                      <Button
                        size="small"
                        color="inherit"
                        startIcon={
                          <AddIcon sx={{ fontSize: '16px !important' }} />
                        }
                        onClick={() => {
                          setOpenerShown(true)
                          setTarget('opener')
                          requestAnimationFrame(() =>
                            openerRef.current?.focus()
                          )
                        }}
                        sx={{
                          color: 'text.secondary',
                          fontSize: 12.5,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {t(
                          'teamOpt.writer.addOpenerShort',
                          'First rotation only'
                        )}
                      </Button>
                    )
                  }
                />
                <OptionalSyntaxHint
                  bar
                  onInsert={insert}
                  onToggleSyntax={
                    !syntaxOpen ? () => setSyntaxOpen(true) : undefined
                  }
                />
                {syntaxOpen && (
                  <SyntaxSheet
                    members={members}
                    names={names}
                    constellations={ownTeam.constellations}
                  />
                )}
              </Box>
              {!!warnings.length && (
                <Box
                  role="status"
                  sx={(theme) => ({
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 0.25,
                    px: 1.5,
                    py: 1,
                    borderRadius: tokens.radius.inset,
                    bgcolor: alpha(theme.palette.warning.main, 0.07),
                    border: `1px solid ${alpha(theme.palette.warning.main, 0.22)}`,
                  })}
                >
                  {warnings.map((w) => (
                    <Typography key={w} variant="body2" color="warning.main">
                      {simText(w)}
                    </Typography>
                  ))}
                </Box>
              )}
            </WriterSection>
            {result?.sim && seconds !== undefined ? (
              <>
                {/* how long it takes (the frame settings it plays with beside), then its timeline */}
                <WriterSection>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      columnGap: 1.5,
                      rowGap: 1,
                      mb: 1.25,
                    }}
                  >
                    {/* the time per rotation, and what of it is waiting for cooldowns */}
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'baseline',
                        flexWrap: 'wrap',
                        columnGap: 1.25,
                        rowGap: 0.5,
                        minWidth: 0,
                      }}
                    >
                      <Typography sx={type.figure}>
                        {dec1(seconds)}
                        <Box
                          component="span"
                          sx={{ fontSize: 15, fontWeight: 500, ml: 0.5 }}
                        >
                          s
                        </Box>
                      </Typography>
                      <Typography sx={{ ...type.label, ...numSx }}>
                        {t('teamOpt.writer.perRotation', 'per rotation')} ·{' '}
                        {Math.round(seconds * 60)}{' '}
                        {t('teamOpt.writer.frames', 'frames')}
                      </Typography>
                    </Box>
                    {/* the frame settings it plays with: together on the right, wrapping as one */}
                    <Box
                      sx={{
                        ml: 'auto',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 0.75,
                      }}
                    >
                      {draftEnergy.outOfDate && (
                        <SettingChip
                          label={t('teamOpt.writer.erLabel', 'ER')}
                          value={
                            draftEnergy.working
                              ? t('teamOpt.writer.erWorking', 'Working out…')
                              : t(
                                  'teamOpt.writer.erRefresh',
                                  'Out of date · Refresh'
                                )
                          }
                          edited
                          onClick={
                            draftEnergy.working
                              ? undefined
                              : draftEnergy.refresh
                          }
                          tip={t(
                            'teamOpt.writer.erDraftTip',
                            'Automatic ER and the Burst cadence are worked out for the rotation in use. This draft plays as written, without its Energy, until you refresh: then they are worked out for it, as they will be once you use it.'
                          )}
                        />
                      )}
                      {keys
                        .filter((k) =>
                          result.rotation?.steps.some(
                            (step) =>
                              step.characterKey === k && hasBurst(step.actions)
                          )
                        )
                        .map((k) => {
                          const name =
                            names.find((n) => n.characterKey === k)?.name ?? k
                          const member = savedCalculator?.members[k]
                          const set = !!member?.edited?.includes('burstEvery')
                          // (one set by hand shows at once, the draft's worked out or not)
                          const every = Math.round(
                            ((set ? member?.burstEvery : burstEvery[k]) ?? 1) *
                              copyShare
                          )
                          return (
                            <SettingChip
                              key={k}
                              label={t('teamOpt.writer.burstOf', {
                                defaultValue: '{{name}} Burst',
                                name,
                              })}
                              value={cadenceLabel(every)}
                              edited={set}
                              onClick={
                                member
                                  ? (event) =>
                                      setCadenceMenu({
                                        key: k,
                                        anchor: event.currentTarget,
                                      })
                                  : undefined
                              }
                              tip={
                                set
                                  ? t('teamOpt.writer.burstEverySetTip', {
                                      defaultValue:
                                        'Set by you: {{name}} uses the Burst in 1 of every {{count}} rotations; in the others a fallback written as Q/N3 plays instead. Click to change it, or to go back to Auto.',
                                      name,
                                      count: Math.max(1, every),
                                    })
                                  : t('teamOpt.writer.burstEveryAutoTip', {
                                      defaultValue:
                                        'Auto: inferred from the rotation, a "Q?" or "Q/N3" every 2nd unless its cooldown allows it more rarely. Click to set {{name}}’s yourself.',
                                      name,
                                    })
                              }
                            />
                          )
                        })}
                      <Menu
                        anchorEl={cadenceMenu?.anchor}
                        open={!!cadenceMenu}
                        onClose={() => setCadenceMenu(undefined)}
                      >
                        {[undefined, 1, 2, 3].map((every) => {
                          const key = cadenceMenu?.key
                          const member = key && savedCalculator?.members[key]
                          const set =
                            !!member && !!member.edited?.includes('burstEvery')
                          const selected =
                            every === undefined
                              ? !set
                              : set &&
                                Math.round(
                                  (member?.burstEvery ?? 1) * copyShare
                                ) === every
                          return (
                            <MenuItem
                              key={every ?? 'auto'}
                              selected={selected}
                              onClick={() => {
                                if (key)
                                  pickCadence(
                                    key,
                                    every === undefined
                                      ? undefined
                                      : every / copyShare
                                  )
                                setCadenceMenu(undefined)
                              }}
                            >
                              {every === undefined
                                ? t(
                                    'teamOpt.writer.burstAuto',
                                    'Auto (inferred from the rotation)'
                                  )
                                : cadenceLabel(every)}
                            </MenuItem>
                          )
                        })}
                      </Menu>
                      <SettingChip
                        label={t('teamOpt.timing.swap', 'Swap time')}
                        value={`${timing.swapFrames ?? DEFAULT_SWAP_FRAMES} f`}
                        edited={timing.swapFrames !== undefined}
                        onClick={() => toggleTiming(true)}
                      />
                      <SettingChip
                        label={t('teamOpt.frames.ping', 'Ping')}
                        value={`${timingPing(timing)} ms`}
                        edited={timing.swapFrames !== undefined}
                        onClick={() => toggleTiming(true)}
                      />
                    </Box>
                  </Box>
                  {waited && <WaitsWarning waited={waited} />}
                  {!!sacSummary.length && (
                    <Box sx={{ display: 'grid', gap: 0.5, px: 1.5, py: 0.75 }}>
                      {sacSummary.map(({ key, percent }) => (
                        <Typography key={key} sx={type.label} component="div">
                          <CharacterName characterKey={key} gender={gender} />{' '}
                          {t('teamOpt.writer.sacPercent', {
                            defaultValue:
                              '· Extra Skill used in {{percent}}% of sampled rotations',
                            percent,
                          })}
                        </Typography>
                      ))}
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                        {examples.used && examples.skipped && (
                          <Segmented
                            size="small"
                            value={
                              sacView ??
                              (timelineSim?.optionalSkills?.some(
                                (step) =>
                                  step.played &&
                                  sacHolders.includes(step.characterKey)
                              )
                                ? 'used'
                                : 'skipped')
                            }
                            options={[
                              {
                                value: 'used',
                                label: t(
                                  'teamOpt.writer.sacUsed',
                                  'Extra Skill used'
                                ),
                              },
                              {
                                value: 'skipped',
                                label: t(
                                  'teamOpt.writer.sacSkipped',
                                  'Extra Skill skipped'
                                ),
                              },
                            ]}
                            onChange={(value) =>
                              setSacView(value as 'used' | 'skipped')
                            }
                          />
                        )}
                        <Button
                          size="small"
                          aria-expanded={sacEnergyOpen}
                          onClick={() => setSacEnergyOpen(!sacEnergyOpen)}
                        >
                          {t(
                            'teamOpt.writer.sacEnergy',
                            'Compare ER with Sacrificial'
                          )}
                        </Button>
                      </Box>
                      {sacView === 'skipped' && examples.skipped && (
                        <Typography sx={type.label}>
                          {t(
                            'teamOpt.writer.sacSkipReason',
                            'The Skill was still on cooldown at E?.'
                          )}
                        </Typography>
                      )}
                      {sacEnergyOpen && !sacEnergy && (
                        <Typography role="status" sx={type.label}>
                          {t(
                            'teamOpt.writer.sacEnergyLoading',
                            'Calculating ER…'
                          )}
                        </Typography>
                      )}
                      {sacEnergyOpen && sacEnergy && !sacEnergy.noReset && (
                        <Typography role="status" sx={type.label}>
                          {t(
                            'teamOpt.writer.sacEnergyUnavailable',
                            'ER comparison unavailable.'
                          )}
                        </Typography>
                      )}
                      {sacEnergyOpen &&
                        sacEnergy?.noReset &&
                        sacEnergy.average && (
                          <Box
                            component="table"
                            sx={{
                              fontSize: 12,
                              textAlign: 'right',
                              width: '100%',
                            }}
                          >
                            <thead>
                              <tr>
                                <th scope="col">
                                  {t('teamOpt.writer.sacMember', 'Member')}
                                </th>
                                <th scope="col">
                                  {t('teamOpt.writer.sacSafe', 'No reset')}
                                </th>
                                <th scope="col">
                                  {t(
                                    'teamOpt.writer.sacAverage',
                                    'Average with Sacrificial'
                                  )}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {team.members.map((key) => (
                                <tr key={key}>
                                  <th scope="row">
                                    <CharacterName
                                      characterKey={key}
                                      gender={gender}
                                    />
                                  </th>
                                  <td>
                                    {sacEnergy.noReset?.[key] === undefined
                                      ? '—'
                                      : `${Math.ceil(sacEnergy.noReset[key]!)}%`}
                                  </td>
                                  <td>
                                    {sacEnergy.average?.[key] === undefined
                                      ? '—'
                                      : `${Math.ceil(sacEnergy.average[key]!)}%`}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </Box>
                        )}
                    </Box>
                  )}
                  <RotationTimeline
                    {...timelineProps(
                      shown?.rotation ?? result.rotation,
                      timelineSim ?? result.sim
                    )}
                    onOpenDetail={openDetail}
                  />
                  {/* the detailed timeline: its own large window */}
                  <TimelineDetailDialog
                    open={detailOpen}
                    onClose={() => setDetailOpen(false)}
                    seconds={seconds ?? result.sim.frames / 60}
                    text={text}
                  >
                    <RotationTimeline
                      {...timelineProps(
                        shown?.rotation ?? result.rotation,
                        timelineSim ?? result.sim
                      )}
                      detail
                      // (a bar double-clicked here: its step selected; the window stays, where
                      // the simple timeline's bar opens the step's timing)
                      onSelect={setSelectedStep}
                      stats={momentStats}
                      effects={momentEffects}
                      onMoment={momentOn ? setMoment : undefined}
                    />
                  </TimelineDetailDialog>
                  {openedHit && (
                    <AttackEditor
                      open
                      readOnly
                      overrides={figures ? undefined : kqmOverrides}
                      onClose={() => setOpenedHit(undefined)}
                      teamId={teamId}
                      characterKey={openedHit.characterKey}
                      data={teamData?.[openedHit.characterKey]?.target}
                      attack={openedHit.attack}
                      moment={openedHit.moment}
                      stepper={hitStepper}
                      buffs={buffsForAttacker(
                        (figures ? teamBuffs : kqmBuffs) ?? [],
                        openedHit.characterKey
                      )}
                      mainStatAssumptionLevel={teamOpt.assumeMaxMain ? 20 : 0}
                      members={members}
                      onField={
                        (figures ? teamOpt.onField : teamOpt.kqm?.onField) ??
                        openedHit.characterKey
                      }
                      onChange={noop}
                      onDuplicate={noop}
                      onRemove={noop}
                    />
                  )}
                </WriterSection>
                {hasReactions(timelineSim ?? result.sim) && (
                  <WriterSection
                    title={t('teamOpt.writer.reactionsTitle', 'Reactions')}
                    info={t(
                      'teamOpt.writer.reactionsInfo',
                      'The reactions in the rotations the timeline shows: how many, their damage, and for Vaporize, Melt, Spread and Aggravate how many of each attack’s hits reacted and why the others didn’t. Open one to see.'
                    )}
                  >
                    <ReactionSummary
                      sim={timelineSim ?? result.sim}
                      damage={timelineFigures.damage}
                    />
                  </WriterSection>
                )}
                <WriterSection
                  title={t('teamOpt.writer.hitsTitle', 'Hits per rotation')}
                  info={t(
                    'teamOpt.writer.hitsInfo',
                    'Averaged over the rotations played: a hit that lands in some of them and not in others (a random proc, a reaction tick, a buff that is up every other time) counts as a fraction, as 0.5.'
                  )}
                >
                  <HitsSummary
                    members={members}
                    teamData={teamData}
                    attacks={result.attacks}
                    unsupported={result.sim.unsupported}
                  />
                </WriterSection>
                {/* juanlab: which reactions happen and when */}
                <WriterSection
                  title={t('teamOpt.timeline.reactionList.title', 'Reactions')}
                  info={t(
                    'teamOpt.timeline.reactionList.info',
                    'The reactions in the rotation shown in the timeline, in order: who triggers each one, with which hit, and when. Melt and Vaporize say their direction: forward ×2 (Pyro on Cryo, Hydro on Pyro) or reverse ×1.5. In the timeline, the Reactions row marks the on-field member’s: full for forward, hollow for reverse.'
                  )}
                >
                  <ReactionsSummary
                    sim={shown?.sim ?? result.sim}
                    members={memberKeys}
                    teamData={teamData}
                  />
                </WriterSection>
                {!!notes.length && (
                  <WriterSection>
                    <RotationNotes notes={notes} />
                  </WriterSection>
                )}
              </>
            ) : (
              <WriterSection>
                <EmptyTimeline playing={!primed && !!deferred.trim()} />
              </WriterSection>
            )}
          </Box>
          {timingOpen && (
            <Box
              id="rotation-timing"
              component="aside"
              sx={(theme) => ({
                borderLeft: { md: `1px solid ${theme.palette.divider}` },
                borderTop: {
                  xs: `1px solid ${theme.palette.divider}`,
                  md: 'none',
                },
                display: 'flex',
                flexDirection: 'column',
                maxHeight: { md: '76vh' },
                minHeight: 0,
                minWidth: 0,
                [`@media ${SHORT_SCREEN}`]: {
                  maxHeight: 'none',
                  borderLeft: 'none',
                  borderTop: `1px solid ${theme.palette.divider}`,
                },
              })}
            >
              <FrameDataPanel
                members={keys}
                rotation={result?.rotation}
                sim={result?.sim}
                defaults={frameDefaultsWithVersions}
                frameData={frameData}
                setFrameData={setFrameData}
                timing={timing}
                setTiming={setTiming}
                tab={inspectorTab}
                setTab={setInspectorTab}
                selectedStep={selectedStep}
                onSelectStep={setSelectedStep}
              />
            </Box>
          )}
        </Box>
        <Divider />
        <Box
          sx={(theme) => ({
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 1,
            px: { xs: 1.5, sm: 2.5 },
            py: 1.5,
            // (phones and tablets: Use this rotation always in reach, not under the hit lists)
            position: { xs: 'sticky', md: 'static' },
            bottom: 0,
            zIndex: 3,
            bgcolor: 'contentNormal.main',
            borderTop: { xs: `1px solid ${theme.palette.divider}`, md: 'none' },
            borderRadius: { xs: '0 0 12px 12px', md: 0 },
          })}
        >
          {timingEdited && (
            <Typography
              variant="caption"
              color="primary.main"
              sx={{ mr: 'auto' }}
            >
              {t('teamOpt.frames.withEdits', 'with your frame data')}
            </Typography>
          )}
          <Button color="secondary" onClick={onClose}>
            {t('teamOpt.editor.close', 'Close')}
          </Button>
          <Button
            variant="contained"
            disabled={!result?.sim && !stale}
            onClick={apply}
            sx={result?.sim || stale ? giCtaSx : undefined}
          >
            {hadRotation
              ? t('teamOpt.writer.replace', 'Replace rotation')
              : t('teamOpt.writer.apply', 'Use this rotation')}
          </Button>
        </Box>
      </CardThemed>
    </ModalWrapper>
  )
}

/** The text fields: a code surface (monospace, roomy lines, a gold ring when focused) */
export const editorSx = (theme: Theme) => ({
  '& .MuiInputBase-root': {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 14.5,
    lineHeight: 1.75,
    bgcolor: theme.palette.contentDark.main,
    borderRadius: 1.5,
    transition: 'box-shadow .15s',
  },
  '& .MuiOutlinedInput-notchedOutline': {
    borderColor: alpha(theme.palette.text.primary, 0.12),
  },
  '& .MuiInputBase-root:hover .MuiOutlinedInput-notchedOutline': {
    borderColor: alpha(theme.palette.text.primary, 0.24),
  },
  '& .MuiInputBase-root.Mui-focused': {
    boxShadow: `0 0 0 3px ${alpha(theme.palette.primary.main, 0.18)}`,
  },
  '& .MuiInputBase-root.Mui-focused .MuiOutlinedInput-notchedOutline': {
    borderColor: alpha(theme.palette.primary.main, 0.7),
    borderWidth: 1,
  },
  '& textarea::placeholder, & input::placeholder': {
    color: theme.palette.text.secondary,
    opacity: 0.55,
  },
})

/**
 * What the rotation waits for each time it is played (an action not ready when the rotation
 * reaches it, or a swap), as gcsim warns of it: the time per rotation, then each wait
 */
function WaitsWarning({
  waited,
}: {
  waited: NonNullable<ReturnType<typeof writtenWaits>>
}) {
  const { t, i18n } = useTranslation('page_team')
  // "19.8" in English, "19,8" in Italian
  const dec1 = (n: number) =>
    n.toLocaleString(i18n?.language, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })
  return (
    <Box
      role="status"
      sx={(theme) => ({
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 1.25,
        rowGap: 0.75,
        px: 1.5,
        py: 1,
        mb: 1.25,
        borderRadius: tokens.radius.inset,
        bgcolor: alpha(theme.palette.warning.main, 0.07),
        border: `1px solid ${alpha(theme.palette.warning.main, 0.22)}`,
      })}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          color: 'warning.main',
        }}
      >
        <HourglassBottomRoundedIcon sx={{ fontSize: 18 }} />
        <Typography
          sx={{ fontSize: 13.5, fontWeight: 650, color: 'inherit', ...numSx }}
        >
          {t('teamOpt.writer.waitsTitle', {
            defaultValue: 'Waits {{seconds}} s per rotation',
            seconds: dec1(waited.seconds),
          })}
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
        {waited.waits.map((w) => (
          <Box
            key={w.label}
            component="span"
            sx={(theme) => ({
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.625,
              pl: 0.375,
              pr: 0.875,
              height: 24,
              borderRadius: tokens.radius.pill,
              fontSize: 12.5,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              bgcolor: alpha(theme.palette.warning.main, 0.1),
              boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.warning.main, 0.28)}`,
            })}
          >
            <MemberAvatar characterKey={w.characterKey} size={18} />
            <Box
              component="span"
              sx={{ fontFamily: 'ui-monospace, monospace' }}
            >
              {w.action ?? t('teamOpt.writer.waitsSwap', 'swap')}
            </Box>
            <Box component="span" sx={{ color: 'text.secondary', ...numSx }}>
              {dec1(w.seconds)} s
            </Box>
          </Box>
        ))}
      </Box>
      <Typography
        sx={{
          ...type.label,
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          ml: { sm: 'auto' },
        }}
      >
        {t('teamOpt.writer.waitsShortHint', 'Not ready in time')}
        <InfoTooltipInline
          title={t(
            'teamOpt.writer.waitsTip',
            'Played back to back, an action can still be on cooldown when the rotation reaches it again (a Burst used late in one rotation and early in the next): the team stands idle until it is ready. The time per rotation includes the waits, so they lower DPS. Use it later in the rotation, make the rotation longer, or write E? / Q? (or Q?/N4) to skip or replace it when not ready. The timeline shows each wait hatched, where it happens.'
          )}
        />
      </Typography>
    </Box>
  )
}

/** A frame setting in the summary (opens the timing inspector; without `onClick`, shown only) */
function SettingChip({
  label,
  value,
  edited,
  onClick,
  tip,
}: {
  label: string
  value: string
  edited: boolean
  onClick?: (event: ReactMouseEvent<HTMLElement>) => void
  /** What it is, on hover or focus */
  tip?: string
}) {
  const chip = (
    <ButtonBase
      onClick={onClick}
      disabled={!onClick && !tip}
      disableRipple={!onClick}
      sx={(theme) => ({
        cursor: onClick ? 'pointer' : 'default',
        gap: 0.75,
        px: 1,
        py: 0.375,
        borderRadius: 1.25,
        fontSize: 12.5,
        color: 'text.secondary',
        border: `1px solid ${
          edited
            ? alpha(theme.palette.primary.main, 0.5)
            : alpha(theme.palette.text.primary, 0.12)
        }`,
        '&:hover': { color: 'text.primary' },
      })}
    >
      {label}
      <Box
        component="span"
        sx={{
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
          color: edited ? 'primary.main' : 'text.primary',
        }}
      >
        {value}
      </Box>
    </ButtonBase>
  )
  return tip ? (
    <Tooltip title={tip} arrow>
      {chip}
    </Tooltip>
  ) : (
    chip
  )
}

/** Before a rotation is written: the timeline's frame, empty */
function EmptyTimeline({ playing }: { playing?: boolean }) {
  const { t } = useTranslation('page_team')
  return (
    <Box
      sx={(theme) => ({
        mt: 1,
        height: 150,
        borderRadius: 1.5,
        border: `1px dashed ${alpha(theme.palette.text.primary, 0.14)}`,
        backgroundImage: `repeating-linear-gradient(90deg, transparent 0 59px, ${alpha(theme.palette.text.primary, 0.05)} 59px 60px)`,
        display: 'grid',
        placeItems: 'center',
        ...(playing && {
          '@keyframes writerPlaying': {
            from: { opacity: 0.45 },
            to: { opacity: 1 },
          },
          '& p': {
            animation: 'writerPlaying .8s ease-in-out infinite alternate',
          },
          '@media (prefers-reduced-motion: reduce)': {
            '& p': { animation: 'none' },
          },
        }),
      })}
    >
      <Typography variant="body2" color="text.secondary">
        {playing
          ? t('teamOpt.writer.playing', 'Playing the rotation…')
          : t('teamOpt.writer.emptyTimeline', 'The rotation plays out here')}
      </Typography>
    </Box>
  )
}

/** One part of an attack in a hit card: what kind of hit it is ("Stellar-Conduct"), how many */
interface HitPart {
  /** Its kinds of hit, the reaction last ("Cyclic", "Melt"); none for the plain hit */
  tags: string[]
  n: number
  path: string[]
}

/**
 * One attack of a member's hit card, named once: its name in the hit's own colour (its element,
 * or its Stellar or Lunar reaction's hue, as in the rotation panel) with its first part's kind
 * and count, its other parts (a Stellar-Conduct hit, a DoT) as quiet rows under it
 */
function HitGroup({
  name,
  parts,
  data,
}: {
  name: string
  parts: HitPart[]
  data: UIData | undefined
}) {
  const [first, ...rest] = parts
  const info = useAttackInfo(data, first.path)
  // in another language, the attack's name from the sheet (`HitLabel`): the label is English
  const { i18n } = useTranslation()
  const english = (i18n?.language ?? 'en').startsWith('en') || !info?.name
  const label = (part: HitPart) =>
    `${name}${part.tags.map((tag) => ` (${tag})`).join('')}`
  const kind = (part: HitPart) => part.tags.join(' · ')
  const color = variantColor(info?.element)
  const count = (value: number, quiet?: boolean) => (
    <Box
      component="span"
      sx={{
        ...numSx,
        fontWeight: quiet ? 500 : 650,
        color: quiet ? 'text.secondary' : 'text.primary',
        textAlign: 'right',
      }}
    >
      {Math.round(value * 100) / 100}
    </Box>
  )
  const tagSx = {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: 11.5,
    color: 'text.secondary',
  } as const
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) auto',
        columnGap: 1.5,
        py: 0.75,
        fontSize: 12.5,
        lineHeight: 1.45,
        '& + &': { borderTop: `1px solid ${tokens.hairline}` },
      }}
    >
      <Tooltip
        title={
          english ? (
            label(first)
          ) : (
            <HitLabel label={label(first)} data={data} path={first.path} />
          )
        }
        placement="top-start"
        enterDelay={600}
        disableInteractive
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 0.75,
            minWidth: 0,
            width: 'fit-content',
            maxWidth: '100%',
          }}
        >
          <Box
            component="span"
            sx={{
              color,
              fontWeight: 550,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {english ? (
              name
            ) : (
              <HitLabel label={label(first)} data={data} path={first.path} />
            )}
          </Box>
          {english && first.tags.length > 0 && (
            <Box component="span" sx={tagSx}>
              {kind(first)}
            </Box>
          )}
        </Box>
      </Tooltip>
      {count(first.n)}
      {rest.map((part) => (
        <Fragment key={kind(part) || part.path.join('.')}>
          <Box component="span" sx={{ ...tagSx, pl: 1.5 }}>
            {english ? (
              kind(part) || name
            ) : (
              <HitLabel label={label(part)} data={data} path={part.path} />
            )}
          </Box>
          {count(part.n, true)}
        </Fragment>
      ))}
    </Box>
  )
}

/**
 * A part of the writer: a hairline above it (not the first), its heading in sentence case, then
 * its content
 */
function WriterSection({
  title,
  info,
  aside,
  first,
  children,
}: {
  title?: ReactNode
  info?: string
  aside?: ReactNode
  first?: boolean
  children: ReactNode
}) {
  return (
    <Box
      component="section"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        minWidth: 0,
        // (space between the parts, no rules: each is a panel or a titled group of its own)
        ...(first ? {} : { mt: { xs: 2, sm: 3 } }),
      }}
    >
      {(title || aside) && (
        <EditorHead label={title} info={info} aside={aside} />
      )}
      {children}
    </Box>
  )
}

function HitsSummary({
  members,
  attacks,
  unsupported,
  teamData,
}: {
  /** The team's data: each attack's own colour (its element or reaction) */
  teamData: TeamData | undefined
  members: TeamOptMember[]
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>> | undefined
  unsupported: CharacterKey[]
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  return (
    // (columns by the space it has, not the screen: the frame data panel beside it narrows it.
    // Every member in a row when they fit, else two by two, never 3 + 1)
    <Box sx={{ containerType: 'inline-size' }}>
      <Box
        sx={{
          display: 'grid',
          gap: 1,
          gridTemplateColumns: 'minmax(0, 1fr)',
          '@container (min-width: 480px)': {
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          },
          [`@container (min-width: ${members.length * 250}px)`]: {
            gridTemplateColumns: `repeat(${members.length}, minmax(0, 1fr))`,
          },
        }}
      >
        {members.map(({ characterKey }) => {
          // each attack once ("Palestar Crown"), its kinds of hit (Cryo, Stellar-Conduct) as its parts
          const groups = new Map<string, HitPart[]>()
          for (const a of attacks?.[characterKey] ?? []) {
            // "Wing Dance Move (Stellar-Swirl)": the attack, then what kind of hit it is
            const { name, tags } = attackHitGroup(a)
            const parts = groups.get(name) ?? []
            const part = parts.find((p) => p.tags.join('|') === tags.join('|'))
            if (part) part.n += a.hits ?? 1
            else parts.push({ tags, n: a.hits ?? 1, path: a.path })
            groups.set(name, parts)
          }
          const sums = [...groups.values()].map((parts) =>
            parts.reduce((sum, p) => sum + p.n, 0)
          )
          const total = sums.reduce((a, b) => a + b, 0)
          return (
            <Box
              key={characterKey}
              sx={{
                px: 1.5,
                pt: 1.25,
                pb: 0.75,
                borderRadius: tokens.radius.inset,
                bgcolor: tokens.inset,
                border: tokensHairline,
                minWidth: 0,
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  pb: 0.75,
                  borderBottom: tokensHairline,
                }}
              >
                <MemberAvatar characterKey={characterKey} size={24} />
                <Typography noWrap sx={{ fontSize: 14, fontWeight: 650 }}>
                  <CharacterName characterKey={characterKey} gender={gender} />
                </Typography>
                <Typography
                  component="span"
                  sx={{
                    ...type.label,
                    ...numSx,
                    ml: 'auto',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {!kitModels[characterKey]
                    ? t('teamOpt.writer.noKitShort', 'attacks kept')
                    : t('teamOpt.writer.hitCount', {
                        defaultValue: '{{count}} hits',
                        count: Math.round(total * 100) / 100,
                      })}
                </Typography>
              </Box>
              {unsupported.includes(characterKey) ? null : groups.size ? (
                <Box>
                  {[...groups].map(([name, parts]) => (
                    <HitGroup
                      key={name}
                      name={name}
                      parts={parts}
                      data={teamData?.[characterKey]?.target}
                    />
                  ))}
                </Box>
              ) : (
                <Typography variant="caption" color="text.secondary">
                  {t('teamOpt.writer.none', 'No hits')}
                </Typography>
              )}
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}

/**
 * What the simulation assumed or could not check: shown by default (still collapsible), each a
 * short row (its subject, then what it says)
 */
function RotationNotes({ notes }: { notes: string[] }) {
  const { t } = useTranslation('page_team')
  const simText = useSimText()
  const [open, setOpen] = useState(true)
  return (
    <Disclosure
      open={open}
      onToggle={() => setOpen((o) => !o)}
      label={t('teamOpt.writer.notes', 'Notes')}
      count={notes.length}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'auto minmax(0, 1fr)',
          columnGap: 1.5,
          rowGap: 0.75,
          mt: 0.5,
          p: 1.5,
          borderRadius: 1.5,
          bgcolor: tokens.inset,
          border: tokensHairline,
          fontSize: 12.5,
          lineHeight: 1.5,
        }}
      >
        {notes.map((note) => {
          const text = simText(note)
          const at = text.indexOf(': ')
          const subject = at > 0 && at < 28 ? text.slice(0, at) : ''
          return (
            <Fragment key={note}>
              <Box
                component="span"
                sx={{ fontWeight: 650, whiteSpace: 'nowrap' }}
              >
                {subject}
              </Box>
              <Box component="span" sx={{ color: 'text.secondary' }}>
                {subject ? text.slice(at + 2) : text}
              </Box>
            </Fragment>
          )
        })}
      </Box>
    </Disclosure>
  )
}

const tokensHairline = `1px solid ${tokens.hairline}`

/** (a chip pressed keeps the cursor in the text: it inserts there) */
const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault()

/** One row under the writer: the members (insert their name) and the action words */
export function WriterQuickRow({
  members,
  constellations,
  onInsert,
  draft,
  into,
  trailing,
  bar,
  sacrificial,
}: {
  members: readonly { characterKey: CharacterKey }[]
  constellations?: Partial<Record<CharacterKey, number>>
  onInsert: (word: string) => void
  draft?: ReactNode
  /** The box the words go into, when there are several (shown with the row) */
  into?: string
  /** At the row's end (the writer: add the first-rotation-only box) */
  trailing?: ReactNode
  /** The writer's code panel: a bar along its bottom */
  bar?: boolean
  /** The members holding a Sacrificial weapon: an E? word and a hint for them */
  sacrificial?: readonly CharacterKey[]
}) {
  const { t, i18n } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  const memberNames = useMemo<RotationMember[]>(
    () =>
      members.map(({ characterKey }) => ({
        characterKey,
        name: i18n.t(
          `charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`
        ),
      })),
    [members, i18n, gender]
  )
  const quickTokens = useMemo(
    () => teamQuickTokens(members, memberNames, t, constellations),
    [members, memberNames, t, constellations]
  )
  const chip = (theme: Theme) => ({
    height: 28,
    px: 1,
    gap: 0.625,
    borderRadius: tokens.radius.control,
    fontSize: 13,
    color: alpha(theme.palette.text.primary, 0.82),
    bgcolor: alpha(theme.palette.text.primary, 0.035),
    boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.text.primary, 0.1)}`,
    ...quickSx,
    '&:hover, &.Mui-focusVisible': {
      color: 'text.primary',
      bgcolor: alpha(theme.palette.primary.main, 0.1),
      boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.primary.main, 0.55)}`,
    },
    '&:active': { bgcolor: alpha(theme.palette.primary.main, 0.18) },
  })
  const tip = (what: string) =>
    into
      ? t('teamOpt.writer.insertInto', {
          defaultValue: 'Insert {{what}} into {{box}}',
          what,
          box: into,
        })
      : what
  return (
    <Box
      sx={(theme) => ({
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 0.625,
        ...(bar && {
          px: { xs: 1.25, sm: 1.75 },
          py: 1.125,
          borderTop: `1px solid ${tokens.hairline}`,
          bgcolor: alpha(theme.palette.common.black, 0.14),
        }),
      })}
    >
      {into && (
        <Typography
          component="span"
          sx={{
            fontSize: 12,
            color: 'text.secondary',
            whiteSpace: 'nowrap',
            mr: 0.5,
          }}
        >
          {t('teamOpt.writer.into', 'Into')}{' '}
          <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>
            {into}
          </Box>
        </Typography>
      )}
      {members.map(({ characterKey }) => {
        const name = i18n.t(
          `charNames_gen:${charKeyToLocGenderedCharKey(characterKey, gender)}`
        )
        return (
          <Tooltip
            key={characterKey}
            arrow
            title={
              into
                ? tip(name)
                : t('teamOpt.writer.insertMember', 'Insert {{name}}', { name })
            }
          >
            <ButtonBase
              onClick={() => onInsert(name)}
              onMouseDown={keepFocus}
              sx={(theme) => ({
                ...chip(theme),
                pl: 0.5,
                // (the member's colour, as in the text and the timeline)
                '& .lane': { bgcolor: laneColor(theme, characterKey) },
              })}
            >
              <MemberAvatar characterKey={characterKey} size={20} />
              {name}
              <Box
                className="lane"
                component="span"
                sx={{ width: 5, height: 5, borderRadius: '50%', ml: 0.25 }}
              />
            </ButtonBase>
          </Tooltip>
        )
      })}
      <Box
        sx={(theme) => ({
          width: '1px',
          height: 18,
          mx: 0.5,
          bgcolor: alpha(theme.palette.text.primary, 0.12),
        })}
      />
      {quickTokens.map((tok) => (
        <Tooltip
          key={tok.key}
          arrow
          describeChild={!!tok.caption}
          title={tip(tok.label)}
        >
          <ButtonBase
            onClick={() => onInsert(tok.text)}
            onMouseDown={keepFocus}
            sx={(theme) => ({
              ...chip(theme),
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 13,
              minWidth: 34,
              px: 0.875,
              ...(tok.characterKey && {
                '& .lane': { bgcolor: laneColor(theme, tok.characterKey) },
              }),
            })}
          >
            {tok.characterKey && (
              <Box
                className="lane"
                component="span"
                sx={{ width: 5, height: 5, borderRadius: '50%' }}
              />
            )}
            {tok.caption ?? tok.text}
          </ButtonBase>
        </Tooltip>
      ))}
      {!!sacrificial?.length && (
        <Tooltip
          arrow
          title={t('teamOpt.writer.sacOptionalTip', 'Use Skill again if ready')}
        >
          <ButtonBase
            aria-label={t(
              'teamOpt.writer.sacOptionalTip',
              'Use Skill again if ready'
            )}
            onClick={() => onInsert('E?')}
            onMouseDown={keepFocus}
            sx={chip}
          >
            E?
          </ButtonBase>
        </Tooltip>
      )}
      {!!sacrificial?.length && (
        <Tooltip
          arrow
          title={t(
            'teamOpt.writer.sacAssumedTip',
            'Use Skill again as if Sacrificial reset it'
          )}
        >
          <ButtonBase
            aria-label={t(
              'teamOpt.writer.sacAssumedTip',
              'Use Skill again as if Sacrificial reset it'
            )}
            onClick={() => onInsert('E!')}
            onMouseDown={keepFocus}
            sx={chip}
          >
            E!
          </ButtonBase>
        </Tooltip>
      )}
      {(draft || trailing) && (
        <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center' }}>
          {draft}
          {trailing}
        </Box>
      )}
      {!!sacrificial?.length && (
        <Typography
          sx={{ width: '100%', color: 'text.secondary', fontSize: 12 }}
        >
          {t('teamOpt.writer.sacrificialHint', {
            defaultValue:
              '{{names}}: a Sacrificial weapon can reset the Skill. Write E? after it to cast it again when it does (its chance is averaged in), or E! to take the reset as given.',
            names: memberNames
              .filter((m) => sacrificial.includes(m.characterKey))
              .map((m) => m.name)
              .join(', '),
          })}
        </Typography>
      )}
      {members.some(
        ({ characterKey }) => characterKey === 'YumemizukiMizuki'
      ) && (
        <Typography
          sx={{ width: '100%', color: 'text.secondary', fontSize: 12 }}
        >
          {t(
            'teamOpt.writer.mizukiOutOfRangeHint',
            'Use the Mizuki shortcut just after her Skill (E). OUT0.8 means spend 0.8 s outside cloud range, then return.'
          )}
        </Typography>
      )}
    </Box>
  )
}

/** Always-visible inline hint surfacing optional / fallback notation (`E?`, `Q?`, `Q?/N4`) */
export function OptionalSyntaxHint({
  onInsert,
  onToggleSyntax,
  bar,
}: {
  onInsert?: (word: string) => void
  onToggleSyntax?: () => void
  bar?: boolean
}) {
  const { t } = useTranslation('page_team')
  const code = (token: string) => {
    const sx = (theme: Theme) => ({
      display: 'inline-flex',
      alignItems: 'center',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: 11.5,
      lineHeight: 1.4,
      px: 0.625,
      py: 0.125,
      borderRadius: 0.75,
      color: 'text.primary',
      bgcolor: alpha(theme.palette.text.primary, 0.06),
      boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.text.primary, 0.12)}`,
      ...(onInsert && {
        cursor: 'pointer',
        ...quickSx,
        '&:hover, &.Mui-focusVisible': {
          bgcolor: alpha(theme.palette.primary.main, 0.12),
          boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.primary.main, 0.5)}`,
        },
      }),
    })
    return onInsert ? (
      <ButtonBase
        component="button"
        type="button"
        onMouseDown={keepFocus}
        onClick={() => onInsert(token)}
        aria-label={t('teamOpt.writer.insertToken', {
          defaultValue: 'Insert {{token}}',
          token,
        })}
        sx={sx}
      >
        {token}
      </ButtonBase>
    ) : (
      <Box component="code" sx={sx}>
        {token}
      </Box>
    )
  }
  return (
    <Box
      sx={(theme) => ({
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: 0.625,
        rowGap: 0.5,
        fontSize: 12,
        lineHeight: 1.5,
        color: 'text.secondary',
        ...(bar && {
          px: { xs: 1.25, sm: 1.75 },
          py: 0.875,
          borderTop: `1px solid ${tokens.hairline}`,
          bgcolor: alpha(theme.palette.common.black, 0.08),
        }),
      })}
    >
      <span>{t('teamOpt.writer.optionalHint.prefix', 'Tip:')}</span>
      {code('E?')}
      <span>{t('teamOpt.writer.optionalHint.slash', '/')}</span>
      {code('Q?')}
      <span>
        {t(
          'teamOpt.writer.optionalHint.ready',
          'cast only when ready (skip instead of waiting) ·'
        )}
      </span>
      {code('Q?/N4')}
      <span>{t('teamOpt.writer.optionalHint.or', 'or')}</span>
      {code('E?/N2')}
      <span>
        {t(
          'teamOpt.writer.optionalHint.fallback',
          'play a fallback when not ready ·'
        )}
      </span>
      {code('[Q E]?/[N3 N3]')}
      <span>
        {t(
          'teamOpt.writer.optionalHint.group',
          'a group only when Q is ready, else the fallback ·'
        )}
      </span>
      {code('3[N3 CA]')}
      <span>{t('teamOpt.writer.optionalHint.repeat', 'repeats a combo')}</span>
      {onToggleSyntax && (
        <ButtonBase
          type="button"
          onClick={onToggleSyntax}
          sx={{
            ml: { sm: 'auto' },
            fontSize: 12,
            fontWeight: 600,
            color: 'primary.main',
            borderRadius: 0.75,
            px: 0.5,
            '&:hover': { textDecoration: 'underline' },
          }}
        >
          {t('teamOpt.writer.optionalHint.more', 'More syntax')}
        </ButtonBase>
      )}
    </Box>
  )
}

/** A code box's heading: its name (and ⓘ), with its own controls on the right */
function EditorHead({
  label,
  info,
  aside,
  sx,
}: {
  label?: ReactNode
  info?: string
  aside?: ReactNode
  sx?: object
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 0.75,
        minHeight: 30,
        ...sx,
      }}
    >
      <Typography component="h3" sx={type.title}>
        {label}
      </Typography>
      {info && <InfoTooltipInline title={info} />}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 0.5,
          minWidth: 0,
          maxWidth: '100%',
          ml: { xs: 0, sm: 'auto' },
          flexBasis: { xs: '100%', sm: 'auto' },
        }}
      >
        {aside}
      </Box>
    </Box>
  )
}

/** How a rotation is written: team-specific mechanics first, then universal syntax */
function SyntaxSheet({
  members,
  names,
  constellations,
}: {
  members: readonly { characterKey: CharacterKey }[]
  names: readonly RotationMember[]
  constellations?: Partial<Record<CharacterKey, number>>
}) {
  const { t } = useTranslation('page_team')
  const { teamRows, generalRows, examples } = useMemo(
    () => teamSyntaxRows(members, names, t, constellations),
    [members, names, t, constellations]
  )
  const listSx = {
    m: 0,
    display: 'grid',
    gridTemplateColumns: {
      xs: 'max-content minmax(0, 1fr)',
      md: 'max-content minmax(0, 1fr) max-content minmax(0, 1fr)',
    },
    columnGap: 2,
    rowGap: 0.75,
    fontSize: 12.5,
    lineHeight: 1.5,
    '& dt': {
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      color: 'text.primary',
      whiteSpace: 'nowrap',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 0.625,
    },
    '& dd': { m: 0, color: 'text.secondary' },
  } as const
  return (
    <Box
      id="rotation-syntax"
      sx={{
        px: { xs: 1.25, sm: 1.75 },
        py: 1.5,
        borderTop: `1px solid ${tokens.hairline}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
      }}
    >
      {!!teamRows.length && (
        <Box
          sx={{
            pb: 1.25,
            borderBottom: `1px solid ${tokens.hairline}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 0.75,
          }}
        >
          <Typography sx={{ ...type.label, fontWeight: 600 }}>
            {t('teamOpt.writer.syntax.forTeam', 'For this team')}
          </Typography>
          <Box component="dl" sx={listSx}>
            {teamRows.map(({ code, meaning, characterKey }) => (
              <Fragment key={code}>
                <dt>
                  {characterKey && (
                    <Box
                      component="span"
                      sx={(theme) => ({
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        bgcolor: laneColor(theme, characterKey),
                        flexShrink: 0,
                      })}
                    />
                  )}
                  {code}
                </dt>
                <dd>{meaning}</dd>
              </Fragment>
            ))}
          </Box>
        </Box>
      )}
      <Box component="dl" sx={listSx}>
        {generalRows.map(({ code, meaning }) => (
          <Fragment key={code}>
            <dt>{code}</dt>
            <dd>{meaning}</dd>
          </Fragment>
        ))}
      </Box>
      {/* whole rotations with the conditional forms, as they are written */}
      <Box
        sx={{
          pt: 1.25,
          borderTop: `1px solid ${tokens.hairline}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 0.75,
        }}
      >
        <Typography sx={{ ...type.label, fontWeight: 600 }}>
          {t('teamOpt.writer.syntax.examples', 'Examples')}
        </Typography>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
            gap: 1,
          }}
        >
          {examples.map(({ code, meaning }) => (
            <Box
              key={code}
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 0.5,
                p: 1,
                borderRadius: 1.5,
                bgcolor: tokens.inset,
              }}
            >
              <Box
                component="code"
                sx={{
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  fontSize: 12.5,
                  color: 'text.primary',
                  overflowWrap: 'anywhere',
                }}
              >
                {code}
              </Box>
              <Typography
                sx={{ fontSize: 12, lineHeight: 1.45, color: 'text.secondary' }}
              >
                {meaning}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>
      <Typography sx={{ fontSize: 12, color: 'text.secondary', opacity: 0.8 }}>
        <Trans
          t={t}
          i18nKey="teamOpt.writer.syntax.credit"
          defaults="Automatic entry skills are included; actions not modelled are listed in the notes. Frame data: <gcsim>gcsim</gcsim> and <kqmsim>kqmsim</kqmsim> (AGPLv3)."
          components={{
            gcsim: (
              <Link
                href="https://github.com/genshinsim/gcsim"
                target="_blank"
                rel="noopener noreferrer"
                color="inherit"
              />
            ),
            kqmsim: (
              <Link
                href="https://github.com/KQM-git/kqmsim"
                target="_blank"
                rel="noopener noreferrer"
                color="inherit"
              />
            ),
          }}
        />
      </Typography>
    </Box>
  )
}
