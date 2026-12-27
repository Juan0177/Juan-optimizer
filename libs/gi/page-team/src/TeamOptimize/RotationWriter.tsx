import {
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
import type { OpenerPlay } from '@genshin-optimizer/engine/optimizers/rotation'
import { openerTiming } from '@genshin-optimizer/engine/optimizers/rotation'
import { previewRotation } from '@genshin-optimizer/engine/optimizers/team'
import type {
  FrameData,
  RotationAction,
  RotationMember,
  RotationTemplate,
  SimHit,
} from '@genshin-optimizer/engine/sim'
import {
  gcsimRotation,
  isSacrificialWeapon,
  kitModels,
  looksLikeGcsim,
  namedCharacters,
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
  simTeamPrint,
  simulateWritten,
  simulateWrittenAsync,
  tabStartsWithoutEnergy,
  teamBurstEvery,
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
import SyncAltRoundedIcon from '@mui/icons-material/SyncAltRounded'
import TuneIcon from '@mui/icons-material/Tune'
import UndoRoundedIcon from '@mui/icons-material/UndoRounded'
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
  Tooltip,
  Typography,
} from '@mui/material'
import type { ClipboardEvent, ReactNode } from 'react'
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
import { GcsimDialog } from '../gcsim/GcsimDialog'
import { AttackEditor } from './AttackEditor'
import { HitLabel, useAttackInfo, variantColor } from './AttackName'
import type { TeamBuff } from './buffs'
import { buffsForAttacker, useTeamBuffs } from './buffs'
import { changeBurstCadence, useDraftEnergy } from './draftEnergy'
import { FirstRotationsButton } from './FirstRotationsButton'
import { FrameDataPanel, type FrameTab } from './FrameDataPanel'
import { GcsimImportDialog } from './GcsimImport'
import { gcsimLinkOf } from './gcsimLink'
import { HitsExportButton } from './HitsExport'
import { attackHitGroup } from './hitLabel'
import { MemberAvatar } from './MemberAvatar'
import {
  NewRotationTeamDialog,
  OutsidersNotice,
  useEveryoneNames,
} from './NewRotationTeam'
import { RotationCode } from './RotationCode'
import {
  BurstCadenceChip,
  SettingChip,
  SwapTimeChip,
} from './RotationSettingChip'
import { TemplatesButton } from './RotationTemplates'
import type { TimelineMoment } from './RotationTimeline'
import { laneColor, RotationTimeline, SHORT_SCREEN } from './RotationTimeline'
import type { RotationTimingSettings } from './RotationTiming'
import {
  firstRotations,
  frameOverrides,
  openerCounted,
  PlayerSkillDropdown,
  RotationsDropdown,
  STEADY_RANGE,
  withOpenerCounted,
} from './RotationTiming'
import { RotationWarnings } from './RotationWarnings'
import {
  applySavedRotationAsync,
  applyWritten,
  cadencePrint,
  cadenceReplay,
  enemyPrint,
  enemyReplay,
  refreshSavedRotation,
  tabBurstEvery,
  unplayedImport,
  useMemberNames,
  useSimTeam,
} from './rotationReplay'
import type { RotationPlayed } from './rotationSearchSource'
import type { WriterUndo } from './rotationStore'
import {
  cadenceKey,
  changedMembers,
  consKey,
  copiedKey,
  enemyKey,
  exampleRotation,
  frameDataKey,
  openerDraftKey,
  openerKey,
  playedConstellations,
  readStored,
  restoreWriterUndo,
  rotationIdOf,
  saveDrafts,
  scopeAttacks,
  setOpenerDraft,
  setRotationDraft,
  storageKey,
  timingKey,
  untimedRotation,
  useAppliedRotation,
  useRotationSettings,
  useRotationText,
  useStored,
  writeStored,
} from './rotationStore'
import { starterRotation, templateText } from './rotationText'
import { teamQuickTokens, teamSyntaxRows } from './rotationWriterHints'
import { useSimText } from './simText'
import { staminaWaitsText } from './staminaWaits'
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
import { energyShownSim } from './useEnergyTimeline'
import type { SetTeamOpt, TeamOptUpdate } from './useTeamOpt'
import { kqmRotationView, sortedJson, useTeamOpt } from './useTeamOpt'
import { useWriterPreview } from './useWriterPreview'
import {
  GcsimExportButton,
  GcsimImportButton,
  SyntaxHelpButton,
  ToolbarGroup,
} from './WriterToolbar'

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
  setTeamOpt: SetTeamOpt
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
  // and the toast says what changed. A weapon or set changed: played again without a word (Team
  // optimize's; KQM's rotation is played with its result's builds)
  const { gender } = useDBMeta()
  // (the tab's: the members' own constellations, or KQM's)
  const ownTeam = useSimTeam(members, kqm)
  const names = useMemberNames(members)
  const rid = rotationIdOf(teamId, kqm)
  const appliedText = useAppliedRotation(rid)
  const { opener, timing, frameData } = useRotationSettings(rid)
  // (the same in whatever order the members stand)
  const consSig = sortedJson(ownTeam.constellations)
  const membersSig = kqm ? '' : simTeamPrint(ownTeam)
  // (another tab's rotation: what was said about this one's goes)
  useEffect(() => setApplied(undefined), [rid, setApplied])
  const isKqm = !!kqm
  // biome-ignore lint/correctness/useExhaustiveDependencies: replay only when the applied rotation, constellations or gear change.
  useEffect(() => {
    const key = consKey(rid)
    if (!appliedText.trim()) return
    const stored = playedConstellations(database, rid)
    // Replay older imports and rotations once, provided the saved attack list has never been edited.
    // (one last played at other constellations is replayed below, with a message)
    const outdated = () =>
      unplayedImport(database, teamId, isKqm) ||
      ((stored === null || stored === consSig) &&
        (untimedRotation(database, teamId, isKqm) ||
          (!isKqm && changedMembers(database, teamId))))
    if (outdated()) {
      const id = setTimeout(() => {
        if (outdated())
          void refreshSavedRotation(database, teamId, { i18n, gender })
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
        const args = {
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
          openerWarning: (warning: string) => warning,
          burstEvery: tabBurstEvery(database, teamId, isKqm),
        }
        result = isKqm
          ? (await previewRotation(args, () => cancelled))?.result
          : await simulateWrittenAsync(args, () => cancelled)
      } catch {
        // (it does not play)
      }
      if (cancelled) return
      database.teams.setRotationFields(rid, {
        Cons: consSig,
        ...(!isKqm && { Members: membersSig }),
      })
      if (!result?.sim) return
      const next = applyWritten({
        database,
        teamId,
        members,
        setTeamOpt: (update) => setTeamOpt(update, true),
        result,
        text: appliedText,
        opener,
        timing,
        frameData,
        kqm: isKqm,
        constellations: ownTeam.constellations,
        preserveDraft: true,
      })
      if (!next) return
      const was = JSON.parse(stored) as Record<string, number>
      // (someone joined or left: said where that was done, with an Undo for the whole of it)
      if (
        members.length !== Object.keys(was).length ||
        members.some((m) => was[m.characterKey] === undefined)
      ) {
        setApplied(undefined)
        return
      }
      const copied = readStored(database, copiedKey(rid))
      writeStored(database, copiedKey(rid), null)
      if (copied === 'asked') {
        setApplied(undefined)
        return
      }
      const saved = database.teams.get(teamId)?.teamOpt
      const after = saved && (kqm ? kqmRotationView(saved) : saved)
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
  }, [isKqm, consSig, membersSig, appliedText, rid])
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
    /** Opens the writer with a rotation and its opener typed in, as a template */
    openRotation: ({ text, opener }: RotationPlayed) => {
      setRotationDraft(database, rid, text)
      setOpenerDraft(database, rid, opener?.text ?? '')
      openStore.openOpener(opener)
    },
    /** Opens the writer importing from gcsim */
    openGcsim: openStore.openGcsim,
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
  let opener: OpenerPlay | undefined
  let gcsim = false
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
      gcsim = false
      set(true)
    },
    openTemplate: (next: RotationTemplate) => {
      template = next
      gcsim = false
      set(true)
    },
    openOpener: (next: OpenerPlay | undefined) => {
      template = undefined
      opener = next
      gcsim = false
      set(true)
    },
    openGcsim: () => {
      template = undefined
      gcsim = true
      set(true)
    },
    /** The template it was opened with (until it closes) */
    takeTemplate: () => template,
    /** The opener typed in it as it was opened (until it closes) */
    takeOpener: () => opener,
    /** Whether it was opened importing from gcsim */
    takeGcsim: () => gcsim,
    close: () => {
      template = undefined
      opener = undefined
      gcsim = false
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
  /** Writes a rotation with its opener (none: without one) */
  setRotation: (rotation: RotationPlayed) => void
  /** Counts and plays the rotation being written otherwise */
  setTiming: (timing: RotationTimingSettings) => void
  saved: {
    opener: string
    timing: RotationTimingSettings
    frameData: FrameData
  }
  /** Closes the writer: the tab has another rotation now */
  close: () => void
}) => ReactNode

/** The writer window, drawn while its store says it is open */
function WriterHost({
  store,
  ...props
}: { store: WriterOpenStore } & Omit<
  Parameters<typeof WriterModal>[0],
  'onClose' | 'takeTemplate' | 'takeOpener' | 'takeGcsim'
>) {
  const open = useSyncExternalStore(store.subscribe, store.get)
  return open ? (
    <WriterModal
      {...props}
      takeTemplate={store.takeTemplate}
      takeOpener={store.takeOpener}
      takeGcsim={store.takeGcsim}
      onClose={store.close}
    />
  ) : null
}

// Coalesce keystrokes before sending a new full play and energy replay.
function useSettled<T>(value: T) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(
      () => startTransition(() => setSettled(value)),
      200
    )
    return () => clearTimeout(timer)
  }, [value])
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
                'teamOpt.timing.draftEdited',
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
  takeOpener,
  takeGcsim,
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
  /** The opener typed in it as it opens: counted, or played before the rotations counted */
  takeOpener?: () => OpenerPlay | undefined
  /** Whether it opens importing from gcsim */
  takeGcsim?: () => boolean
}) {
  const { t, i18n } = useTranslation(['page_team', 'charNames_gen'])
  // "19.8" in English, "19,8" in Italian
  const dec1 = (n: number) =>
    n.toLocaleString(i18n?.language, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })
  const database = useDatabase()
  const { gender } = useDBMeta()
  // the rotation in use, and a draft typed since (kept when the writer is closed without using it):
  // the tab's own (Team optimize's, or KQM's)
  const rid = rotationIdOf(teamId, kqm)
  const { applied, text, setText, isDraft: changed } = useRotationText(rid)
  // (what was typed is saved with the team once the writer closes)
  useEffect(() => saveDrafts, [])
  const savedOpener = useStored(openerKey(rid)) ?? ''
  // (the other tab's written rotation: offered while nothing is written here)
  const otherRid = rotationIdOf(teamId, !kqm)
  const otherText = useStored(storageKey(otherRid)) ?? ''
  const otherOpener = useStored(openerKey(otherRid)) ?? ''
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const openerRef = useRef<HTMLTextAreaElement | null>(null)
  const deferred = useSettled(text)
  const names = useMemberNames(members)
  const memberKeys = useMemo(
    () => members.map((m) => m.characterKey),
    [members]
  )
  const templates = useMemo(() => templatesForTeam(memberKeys), [memberKeys])
  const startsEmpty = tabStartsWithoutEnergy(database, teamId, !!kqm)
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
  const deferredOpener = useSettled(openerText)
  const [openerShown, setOpenerShown] = useState(() => !!openerText.trim())
  // characters the rotation names outside the team (their steps are skipped): a new team with them
  const everyone = useEveryoneNames()
  const named = useMemo(
    () =>
      namedCharacters(
        [openerShown ? deferredOpener : '', deferred].join('\n'),
        names,
        everyone
      ),
    [openerShown, deferredOpener, deferred, names, everyone]
  )
  const [newTeam, setNewTeam] = useState<{
    characters: CharacterKey[]
    rotationFor: (members: readonly RotationMember[]) => {
      text: string
      opener: string
    }
    returnGcsim?: {
      text: string
      paste?: { field: 'loop' | 'opener'; before: string; after: string }
    }
  }>()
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
  // Import from gcsim: its text, and where a paste into a rotation box would have gone
  const [gcsimExport, setGcsimExport] = useState(false)
  const [gcsim, setGcsim] = useState<
    | {
        text: string
        paste?: { field: 'loop' | 'opener'; before: string; after: string }
      }
    | undefined
  >(() => (takeGcsim?.() ? { text: '' } : undefined))
  const handleGcsimPaste =
    (field: 'loop' | 'opener', current: string) =>
    (e: ClipboardEvent<HTMLTextAreaElement>) => {
      // (gcsim pasted in, or a share link: shown converted first)
      const pasted = e.clipboardData.getData('text')
      if (!looksLikeGcsim(pasted) && !gcsimLinkOf(pasted)) return
      e.preventDefault()
      const { selectionStart, selectionEnd } = e.currentTarget
      setGcsim({
        text: pasted,
        paste: {
          field,
          before: current.slice(0, selectionStart),
          after: current.slice(selectionEnd),
        },
      })
    }
  const [timing, setTiming] = useState(() =>
    openerTiming(
      parseTiming(readStored(database, timingKey(rid))),
      takeOpener?.()
    )
  )
  const deferredTiming = useDeferredValue(timing)
  const [frameData, setFrameData] = useState(() =>
    parseFrameData(readStored(database, frameDataKey))
  )
  const deferredFrameData = useDeferredValue(frameData)
  const [frameTab, openFrames] = useState<FrameTab>()
  const [selectedStep, setSelectedStep] = useState<number>()
  const [occurrence, setOccurrence] = useState<number>()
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
  // (using the rotation closes the writer: the team it changes is not played again before that)
  const closing = useRef(false)
  const isKqm = !!kqm
  // Preview the same Burst frequency the tab will play after applying this draft.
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
  const burstKey = JSON.stringify(draftEnergy.burstEvery ?? {})
  const burstEvery = useMemo(
    () => JSON.parse(burstKey) as Partial<Record<CharacterKey, number>>,
    [burstKey]
  )
  // Let the writer open before starting the first preview.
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
  const { preview, nextPreview, energy, energyToggle } = useWriterPreview(
    playArgs,
    primed,
    closing,
    kqm,
    kqmOverrides,
    draftEnergy.energy
  )
  const result = preview?.result
  const [sacView, setSacView] = useState<'used' | 'skipped'>()
  const [sacEnergyOpen, setSacEnergyOpen] = useState(false)
  const repeating = !!result?.counted && result.fromStart === undefined
  const wholeShown = repeating && !!preview?.whole?.sim
  const shown = wholeShown ? preview.whole : result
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
  const energySim = useMemo(
    () => energyShownSim(energy, repeating, true),
    [energy, repeating]
  )
  // (a Sacrificial example asked for: that sample's play, its last rotation)
  const sacExample = sacView ? examples[sacView] : undefined
  const timelineSim = sacExample ?? energySim ?? shown?.sim
  const frameSim = timelineSim ?? result?.sim
  const occurrences = useCallback(
    (index?: number) =>
      [...(frameSim?.actions ?? []), ...(frameSim?.waits ?? [])].filter(
        (a) => a.index === index
      ),
    [frameSim]
  )
  const selectedStart =
    occurrence === undefined
      ? undefined
      : occurrences(selectedStep)[occurrence]?.start
  const chooseStep = useCallback(
    (index?: number, start?: number) => {
      setSelectedStep(index)
      setOccurrence(
        start === undefined
          ? undefined
          : occurrences(index).findIndex((a) => a.start === start)
      )
    },
    [occurrences]
  )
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
      preview?.args !== playArgs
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
    preview,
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
  const countedFrom =
    !sacExample && (wholeShown || (energySim && repeating))
      ? STEADY_REPEATS - STEADY_COUNTED
      : undefined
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
    selectedStart,
    teamData,
    // (on the KQM tab, the KQM builds' effects: never the members' own)
    buffs: figures ? teamBuffs : kqmBuffs,
    damage: timelineFigures.damage,
    measure,
    onHit: openHit,
    onSelect: selectStep,
    countedFrom,
    energy: energySim ? energy : undefined,
    energyToggle,
    actions: hitsExport,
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
  // the rotation as typed, read when its hits are downloaded (the timeline is not drawn again for
  // every key typed)
  const typed = useRef({ text, opener: openerShown ? openerText : '' })
  typed.current = { text, opener: openerShown ? openerText : '' }
  const typedNow = useCallback(() => typed.current, [])
  const exportSim = timelineSim ?? result?.sim
  const timelineBuffs = figures ? teamBuffs : kqmBuffs
  const exportOverrides = figures ? undefined : kqmOverrides
  const hitsExport = useMemo(
    () =>
      exportSim ? (
        <HitsExportButton
          teamId={teamId}
          sim={exportSim}
          countedFrom={countedFrom}
          figures={timelineFigures}
          teamData={teamData}
          buffs={timelineBuffs}
          overrides={exportOverrides}
          builds={figures ? 'own' : 'kqm'}
          rotation={typedNow}
          measure={measure}
          note={
            energySim
              ? t(
                  'teamOpt.hitsExport.energyNote',
                  'Energy is shown: each Burst waits for its Energy (the timed ER calculator), so a rotation can take longer than written.'
                )
              : undefined
          }
        />
      ) : undefined,
    [
      exportSim,
      teamId,
      countedFrom,
      timelineFigures,
      teamData,
      timelineBuffs,
      exportOverrides,
      figures,
      typedNow,
      measure,
      energySim,
      t,
    ]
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
  const selectStep = useCallback(
    (i: number, start?: number) => {
      setDetailOpen(false)
      chooseStep(i, start)
      openFrames('steps')
    },
    [chooseStep]
  )
  const openDetail = useCallback(() => setDetailOpen(true), [])
  const timingEdited =
    timing.swapFrames !== undefined ||
    keys.some((k) => Object.keys(frameData[k] ?? {}).length > 0) ||
    (!!result &&
      Object.keys(frameOverrides(result.rotation, timing.edits)).length > 0)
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
  const unsettled =
    deferred !== text ||
    deferredOpener !== openerText ||
    deferredTiming !== timing ||
    deferredFrameData !== frameData ||
    (!!sacHolders.length && nextPreview?.args !== playArgs)
  const stale = unsettled || nextPreview?.args !== playArgs
  const apply = () => {
    if (!nextPreview?.result?.sim && !stale) return
    // Applying before typing has settled must never carry inferred values from older text.
    const playedCadence = unsettled ? (draftEnergy.fixed ?? {}) : burstEvery
    const applied =
      kqm || stale
        ? simulateWritten({
            kqm: !!kqm,
            text,
            burstEvery: playedCadence,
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
        : nextPreview?.result
    if (!applied?.sim) return
    closing.current = true
    // Save synchronously, but let React schedule the team page refresh behind the dialog close.
    startTransition(() => {
      const undo = applyWritten({
        database,
        teamId,
        members,
        setTeamOpt,
        result: applied,
        playedCadence,
        text,
        opener: openerShown ? openerText : '',
        timing,
        frameData,
        kqm: !!kqm,
        constellations: ownTeam.constellations,
      })
      if (undo) onApplied(undo)
    })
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
            opener={
              openerShown && openerText.trim()
                ? {
                    isCounted: openerCounted(timing),
                    onCounted: (isCounted) =>
                      setTiming(withOpenerCounted(timing, isCounted)),
                  }
                : undefined
            }
            onChange={setTiming}
            variant="outlined"
          />
          <PlayerSkillDropdown
            timing={timing}
            onChange={setTiming}
            variant="outlined"
          />
          <Button
            size="small"
            color="inherit"
            variant="outlined"
            startIcon={<TuneIcon fontSize="small" />}
            onClick={() => openFrames('characters')}
            aria-haspopup="dialog"
            aria-expanded={!!frameTab}
            sx={{ borderColor: 'divider', whiteSpace: 'nowrap' }}
          >
            {t('teamOpt.frames.button', 'Frame data')}
            {timingEdited && (
              <Box
                component="span"
                title={t('teamOpt.timing.hasEdits', 'Timing edited')}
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
            gridTemplateColumns: 'minmax(0, 1fr)',
            minHeight: 0,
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
                    after={
                      isDraft && (
                        <Button
                          size="small"
                          color="inherit"
                          onClick={revert}
                          aria-label={t(
                            'teamOpt.writer.discardDraft',
                            'Discard draft'
                          )}
                          startIcon={<UndoRoundedIcon />}
                          sx={{
                            color: 'text.secondary',
                            whiteSpace: 'nowrap',
                            fontSize: 12.5,
                            minWidth: 0,
                            px: 1,
                            '& .MuiButton-startIcon': { mr: 0.5 },
                            '& .MuiButton-startIcon svg': { fontSize: 16 },
                          }}
                        >
                          {t('teamOpt.writer.discard', 'Discard')}
                        </Button>
                      )
                    }
                    aside={
                      <Box
                        sx={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: 0.75,
                        }}
                      >
                        <ToolbarGroup
                          label={t('teamOpt.writer.startGroup', 'Start from')}
                        >
                          <GcsimImportButton
                            onClick={() => setGcsim({ text: '' })}
                            open={!!gcsim}
                          />
                          <TemplatesButton
                            templates={templates}
                            team={memberKeys}
                            onPick={pickTemplate}
                            onStarter={() => {
                              setText(
                                starterRotation(
                                  names,
                                  templates[0]?.characterKey
                                )
                              )
                              setOpenerText('')
                              setOpenerShown(false)
                            }}
                          />
                          {!text.trim() &&
                            !openerText.trim() &&
                            !!otherText.trim() && (
                              <Button
                                size="small"
                                color="inherit"
                                startIcon={<SyncAltRoundedIcon />}
                                onClick={() => {
                                  setText(otherText)
                                  setOpenerText(otherOpener)
                                  setOpenerShown(!!otherOpener.trim())
                                }}
                              >
                                {kqm
                                  ? t(
                                      'teamOpt.kqm.copyRotation',
                                      'Copy from Team optimize'
                                    )
                                  : t(
                                      'teamOpt.copyKqmRotation',
                                      'Copy from KQM Theorycrafting'
                                    )}
                              </Button>
                            )}
                        </ToolbarGroup>
                        {/* juanlab: KQM's first rotations, before the loop written here */}
                        {!!text.trim() && (
                          <ToolbarGroup
                            label={t('juanlab:firstRotations.button')}
                          >
                            <FirstRotationsButton
                              text={text}
                              names={names}
                              startsEmpty={startsEmpty}
                              onPick={(opener) => {
                                setOpenerText(opener)
                                setOpenerShown(true)
                              }}
                            />
                          </ToolbarGroup>
                        )}
                        {!!text.trim() && (
                          <ToolbarGroup
                            label={t('teamOpt.writer.shareGroup', 'Share')}
                          >
                            <GcsimExportButton
                              onClick={() => setGcsimExport(true)}
                              open={gcsimExport}
                            />
                          </ToolbarGroup>
                        )}
                        {searchButton && (
                          <ToolbarGroup
                            label={t('teamOpt.writer.toolsGroup', 'Tools')}
                          >
                            {searchButton({
                              text,
                              names,
                              setText,
                              setRotation: ({ text, opener }) => {
                                setText(text)
                                setOpenerText(opener?.text ?? '')
                                setOpenerShown(!!opener)
                                setTiming(openerTiming(timing, opener))
                              },
                              setTiming,
                              close: onClose,
                              saved: {
                                opener: openerShown ? openerText : '',
                                timing,
                                frameData,
                              },
                            })}
                          </ToolbarGroup>
                        )}
                        <SyntaxHelpButton
                          open={syntaxOpen}
                          onClick={() => setSyntaxOpen((open) => !open)}
                        />
                      </Box>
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
                    onPaste={handleGcsimPaste('loop', text)}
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
                                    onChange={(_, checked) =>
                                      setTiming(
                                        withOpenerCounted(timing, checked)
                                      )
                                    }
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
                        onPaste={handleGcsimPaste('opener', openerText)}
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
                <GcsimDialog
                  open={gcsimExport}
                  onClose={() => setGcsimExport(false)}
                  teamId={teamId}
                  rotation={{
                    text,
                    opener: openerShown ? openerText : '',
                    names,
                    timing,
                    kqm: isKqm,
                  }}
                />
                {gcsim && (
                  <GcsimImportDialog
                    names={names}
                    initial={gcsim.text}
                    replaces={
                      !text.trim() && !(openerShown && openerText.trim())
                        ? undefined
                        : isDraft
                          ? 'draft'
                          : 'saved'
                    }
                    onClose={() => setGcsim(undefined)}
                    onPasteAsWritten={
                      gcsim.paste &&
                      (() => {
                        const { field, before, after } = gcsim.paste!
                        const next = `${before}${gcsim.text}${after}`
                        if (field === 'opener') setOpenerText(next)
                        else setText(next)
                        setGcsim(undefined)
                        // (the caret after what was pasted, as a paste leaves it)
                        const at = before.length + gcsim.text.length
                        const box = field === 'opener' ? openerRef : inputRef
                        requestAnimationFrame(() => {
                          box.current?.focus()
                          box.current?.setSelectionRange(at, at)
                        })
                      })
                    }
                    onUse={({ rotation, opener }) => {
                      setText(rotation)
                      setOpenerText(opener)
                      setOpenerShown(!!opener.trim())
                      setTarget('loop')
                      setGcsim(undefined)
                    }}
                    newTeam={{
                      everyone,
                      onNewTeam: (characters, script) => {
                        const prev = gcsim
                        setGcsim(undefined)
                        setNewTeam({
                          characters,
                          rotationFor: (members) => {
                            const c = gcsimRotation(script, members)
                            return { text: c.rotation, opener: c.opener }
                          },
                          returnGcsim: { text: script, paste: prev?.paste },
                        })
                      },
                    }}
                  />
                )}
                {newTeam && (
                  <NewRotationTeamDialog
                    characters={newTeam.characters}
                    team={memberKeys}
                    names={everyone}
                    kqm={!!kqm}
                    rotationFor={newTeam.rotationFor}
                    onClose={() => {
                      const back = newTeam.returnGcsim
                      setNewTeam(undefined)
                      if (back) setGcsim(back)
                    }}
                    onCreated={() => {
                      setNewTeam(undefined)
                      onClose()
                    }}
                  />
                )}
              </Box>
              <OutsidersNotice
                outsiders={named
                  .filter((c) => !c.member)
                  .map((c) => c.characterKey)}
                names={everyone}
                onNewTeam={() => {
                  const loop = text
                  const opener = openerShown ? openerText : ''
                  setNewTeam({
                    characters: named.map((c) => c.characterKey),
                    rotationFor: () => ({ text: loop, opener }),
                  })
                }}
              />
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
                  <RotationWarnings
                    warnings={warnings}
                    unledCharges={result?.sim?.unledCharges}
                    loop={{ text, setText }}
                    opener={
                      openerShown
                        ? { text: openerText, setText: setOpenerText }
                        : undefined
                    }
                    // (the play shown can be the one before, until the new one's Energy is in)
                    disabled={unsettled || preview?.args !== playArgs}
                  />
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
                        <Box
                          component="span"
                          role="status"
                          sx={{ display: 'inline-grid' }}
                        >
                          <Box
                            component="span"
                            sx={{
                              gridArea: '1 / 1',
                              visibility: draftEnergy.pending
                                ? 'hidden'
                                : 'visible',
                            }}
                          >
                            {Math.round(seconds * 60)}{' '}
                            {t('teamOpt.writer.frames', 'frames')}
                          </Box>
                          {draftEnergy.pending && (
                            <Box component="span" sx={{ gridArea: '1 / 1' }}>
                              {t('teamOpt.writer.erUpdating', 'Updating ER…')}
                            </Box>
                          )}
                        </Box>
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
                      {draftEnergy.failed && (
                        <SettingChip
                          label={t(
                            'teamOpt.writer.erUnavailable',
                            'ER unavailable'
                          )}
                          value={t('teamOpt.writer.erRetry', 'Retry')}
                          edited
                          onClick={draftEnergy.retry}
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
                          const member = draftEnergy.calculator?.members[k]
                          return (
                            <BurstCadenceChip
                              key={k}
                              name={
                                names.find((n) => n.characterKey === k)?.name ??
                                k
                              }
                              automatic={draftEnergy.automatic}
                              fixed={draftEnergy.fixed?.[k]}
                              every={
                                draftEnergy.energy === 'stale'
                                  ? undefined
                                  : (burstEvery[k] ?? 1)
                              }
                              onChange={
                                member && draftEnergy.automatic
                                  ? (every) =>
                                      setTeamOpt(
                                        changeBurstCadence(isKqm, k, every)
                                      )
                                  : undefined
                              }
                            />
                          )
                        })}
                      <SwapTimeChip timing={timing} setTiming={setTiming} />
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
                {!!notes.length && (
                  <WriterSection>
                    <RotationNotes notes={notes} />
                  </WriterSection>
                )}
              </>
            ) : (
              <WriterSection>
                <EmptyTimeline
                  playing={preview?.args !== playArgs && !!deferred.trim()}
                />
              </WriterSection>
            )}
          </Box>
          {frameTab && (
            <FrameDataPanel
              team={team}
              rotation={shown?.rotation ?? result?.rotation}
              sim={frameSim}
              average={seconds}
              energy={!!energySim && !sacExample}
              onClose={() => openFrames(undefined)}
              onTimeline={() => {
                openFrames(undefined)
                openDetail()
              }}
              onWrite={() => {
                openFrames(undefined)
                requestAnimationFrame(() => {
                  inputRef.current?.focus()
                  inputRef.current?.scrollIntoView({ block: 'center' })
                })
              }}
              frameData={frameData}
              setFrameData={setFrameData}
              timing={timing}
              setTiming={setTiming}
              initialTab={frameTab}
              selectedStep={selectedStep}
              selectedStart={selectedStart}
              onSelectStep={chooseStep}
            />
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
            disabled={!nextPreview?.result?.sim && !stale}
            onClick={apply}
            sx={nextPreview?.result?.sim || stale ? giCtaSx : undefined}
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
    borderRadius: 1,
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
  const onCooldown = waited.waits.some((w) => !w.stamina)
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
            {w.stamina && (
              <Box component="span">
                {t('teamOpt.frames.stamina', 'Stamina')}
              </Box>
            )}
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
        {onCooldown
          ? t('teamOpt.writer.waitsShortHint', 'Not ready in time')
          : t('teamOpt.writer.waitsStaminaHint', 'Not enough Stamina')}
        <InfoTooltipInline
          title={[
            onCooldown &&
              t(
                'teamOpt.writer.waitsTip',
                'Played back to back, an action can still be on cooldown when the rotation reaches it again (a Burst used late in one rotation and early in the next): the team stands idle until it is ready. The time per rotation includes the waits, so they lower DPS. Use it later in the rotation, make the rotation longer, or write E? / Q? (or Q?/N4) to skip or replace it when not ready. The timeline shows each wait hatched, where it happens.'
              ),
            waited.waits.some((w) => w.stamina) && staminaWaitsText(t),
          ]
            .filter(Boolean)
            .join(' ')}
        />
      </Typography>
    </Box>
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
        borderRadius: 1,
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
          borderRadius: 1,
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
  after,
  aside,
  sx,
}: {
  label?: ReactNode
  info?: string
  /** Beside the title (the draft's Discard) */
  after?: ReactNode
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
      {after}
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

/**
 * The syntax sheet's entries: each its code (wrapped within its column, however long) and what it
 * means, two to a row on wider screens; a member's own entries marked with the member's colour
 */
function SyntaxList({
  rows,
}: {
  rows: readonly {
    code: string
    meaning: ReactNode
    characterKey?: CharacterKey
  }[]
}) {
  return (
    <Box
      component="dl"
      sx={{
        m: 0,
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          md: 'repeat(2, minmax(0, 1fr))',
        },
        columnGap: 4,
        fontSize: 12.5,
        lineHeight: 1.5,
      }}
    >
      {rows.map(({ code, meaning, characterKey }) => (
        <Box
          key={code}
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: 'minmax(0, 9.5em) minmax(0, 1fr)',
              sm: 'minmax(0, 12em) minmax(0, 1fr)',
            },
            columnGap: 1.5,
            alignItems: 'baseline',
            py: 0.75,
            borderBottom: `1px solid ${tokens.hairline}`,
          }}
        >
          <Box
            component="dt"
            sx={{
              display: 'flex',
              alignItems: 'baseline',
              gap: 0.75,
              minWidth: 0,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontWeight: 500,
              color: 'text.primary',
              overflowWrap: 'anywhere',
            }}
          >
            {characterKey && (
              <Box
                component="span"
                sx={(theme) => ({
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  bgcolor: laneColor(theme, characterKey),
                  flexShrink: 0,
                  alignSelf: 'center',
                })}
              />
            )}
            <span>{code}</span>
          </Box>
          <Box
            component="dd"
            sx={{ m: 0, minWidth: 0, color: 'text.secondary' }}
          >
            {meaning}
          </Box>
        </Box>
      ))}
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
          <SyntaxList rows={teamRows} />
        </Box>
      )}
      <SyntaxList rows={generalRows} />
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
                borderRadius: 1,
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
      <Typography sx={{ ...type.label }}>
        {t(
          'teamOpt.writer.syntax.gcsim',
          'Coming from gcsim? Paste its config straight into the rotation box, or use From gcsim: it is written out in these words, with what reads differently listed.'
        )}
      </Typography>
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
