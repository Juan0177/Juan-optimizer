import { Fold } from '@genshin-optimizer/common/ui'
import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import { previewRotation } from '@genshin-optimizer/engine/optimizers/team'
import type {
  RotationMember,
  RotationStep,
} from '@genshin-optimizer/engine/sim'
import {
  isSacrificialWeapon,
  parseRotation,
  writtenStepTexts,
} from '@genshin-optimizer/engine/sim'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  simulateWritten,
  type WrittenRotation,
  writtenSeconds,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import EditRoundedIcon from '@mui/icons-material/EditRounded'
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import {
  Fragment,
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { handSetCadences } from './draftEnergy'
import { localizeDecimal } from './format'
import { MemberAvatar } from './MemberAvatar'
import { laneColor } from './RotationTimeline'
import {
  FIRST_ROTATIONS,
  firstRotations,
  openerCounted,
  PlayerSkillDropdown,
  RotationsCountedTip,
  RotationsDropdown,
  STEADY_RANGE,
} from './RotationTiming'
import { RotationWarnings } from './RotationWarnings'
import {
  editorSx,
  insertWord,
  OptionalSyntaxHint,
  type RotationWriterHandle,
  useWriterOpen,
  WriterQuickRow,
} from './RotationWriter'
import { actionCode, writtenWords } from './rotationCodes'
import {
  applyWritten,
  tabBurstEvery,
  useMemberNames,
  useSimTeam,
  writtenHits,
} from './rotationReplay'
import {
  exampleRotation,
  rotationIdOf,
  saveRotationTiming,
  useAppliedRotation,
  useEditedByHand,
  useRotationSettings,
  useRotationText,
} from './rotationStore'
import {
  FieldLabel,
  focusSx,
  hairline,
  insetSx,
  numSx,
  quickSx,
  Segmented,
  tokens,
  type,
} from './ui'
import type { TeamOptUpdate } from './useTeamOpt'

// (Windows has none of the first three: Consolas or Cascadia Mono there)
export const mono =
  'ui-monospace, SFMono-Regular, Menlo, Consolas, "Cascadia Mono", "Liberation Mono", monospace'
const shortcut =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
    ? '⌘ Enter'
    : 'Ctrl+Enter'
/** The width the rotation keeps beside its controls: with less, they go below it */
const besideControls = 440

/**
 * The rotation as text, on the page: read as the members' steps, a click opens the writer dialog
 * (`writer`) to change it; before there is one, typed here and "Use this rotation" turns it into
 * the team's attacks.
 */
export function RotationInline({
  teamId,
  members,
  setTeamOpt,
  writer,
  replaces,
  disabled,
  kqm,
  kqmBuilds,
  trailing,
}: {
  /** Controls alongside or below the rotation readout */
  trailing?: ReactNode
  /** KQM theorycrafting's settings, on its tab: previewed at its constellations, no own gear */
  kqm?: TeamOptKqm
  /** With KQM: the shown result's builds, whose weapon and set effects the preview plays */
  kqmBuilds?: Partial<Record<CharacterKey, KqmBuild>>
  teamId: string
  members: TeamOptMember[]
  setTeamOpt: (update: TeamOptUpdate) => void
  writer: RotationWriterHandle
  /** The team has attacks already: using the text replaces them */
  replaces: boolean
  disabled?: boolean
}) {
  const { t, i18n } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  // (the tab's own rotation: Team optimize's, or KQM's)
  const rid = rotationIdOf(teamId, kqm)
  const { applied, text, setText, isDraft } = useRotationText(rid)
  const settings = useRotationSettings(rid)
  const editedByHand = useEditedByHand(teamId, !!kqm)
  const names = useMemberNames(members)
  const team = useSimTeam(members, kqm, kqmBuilds)
  // (the attacks a rotation leaves are the tab's: at the members' own constellations, or KQM's
  // without the shown builds' gear)
  const ownTeam = useSimTeam(members, kqm)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const [focused, setFocused] = useState(false)
  // read as steps once there is a rotation (a click opens the writer); a text field before
  const editing = focused || !applied.trim()
  // typed and not used yet: played as it is typed (behind the typing)
  const pending = isDraft && !!text.trim()
  // (played once typing pauses: a play takes tens of ms, too long to run on every key)
  const typed = pending ? text : ''
  const [settled, setSettled] = useState(typed)
  // (not while the writer is open: it plays the same text, and this panel is behind it)
  const writing = useWriterOpen(writer)
  useEffect(() => {
    if (writing) return
    const timer = setTimeout(
      () => startTransition(() => setSettled(typed)),
      typed ? 220 : 0
    )
    return () => clearTimeout(timer)
  }, [typed, writing])
  const { opener, timing, frameData } = settings
  const isKqm = !!kqm
  const teamOpt = useTeam(teamId)?.teamOpt
  const tab = kqm ?? teamOpt
  // A draft can use explicit choices immediately. Inferred frequencies belong to the saved text.
  const calculator =
    tab?.energySource === 'calculator' ? tab.energyCalculator : undefined
  const burstEvery = useMemo(
    () => handSetCadences(calculator) ?? {},
    [calculator]
  )
  const prepare = useMemo(
    () =>
      (value: string, as: typeof team = team) => ({
        kqm: isKqm,
        burstEvery,
        text: value,
        opener,
        timing,
        frameData,
        team: as,
        names,
        members,
        database,
        teamId,
        gender,
        openerWarning: (warning: string) =>
          t('teamOpt.writer.openerWarning', {
            defaultValue: 'Opener: {{warning}}',
            warning,
          }),
      }),
    [
      isKqm,
      burstEvery,
      opener,
      timing,
      frameData,
      team,
      names,
      members,
      database,
      teamId,
      gender,
      t,
    ]
  )
  const play = (value: string, as: typeof team = team) => {
    try {
      return { result: simulateWritten(prepare(value, as)) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }
  const sacHolders = useMemo(
    () =>
      members
        .map((m) => m.characterKey)
        .filter((key) => isSacrificialWeapon(team.gear[key]?.weapon)),
    [members, team]
  )
  const [sampled, setSampled] = useState<{
    input: string
    prepare: typeof prepare
    result?: WrittenRotation
    error?: string
  }>()
  useEffect(() => {
    if (!settled.trim() || writing) return undefined
    let cancelled = false
    void previewRotation(prepare(settled), () => cancelled)
      .then((preview) => {
        const result = preview?.result
        if (!cancelled)
          startTransition(() => setSampled({ prepare, input: settled, result }))
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setSampled({
            prepare,
            input: settled,
            error: e instanceof Error ? e.message : String(e),
          })
      })
    return () => {
      cancelled = true
    }
  }, [writing, settled, prepare])
  const sampleReady = sampled?.input === settled && sampled.prepare === prepare
  const played = sampleReady ? sampled : undefined
  const result: WrittenRotation | undefined = played?.result
  const stale = settled !== text || !sampleReady
  const warnings = [
    ...new Set([
      ...(played?.error ? [played.error] : []),
      ...(result?.sim?.warnings ?? result?.rotation.warnings ?? []),
    ]),
  ]

  const submit = () => {
    if (disabled || !pending) return
    const now = kqm
      ? play(text, ownTeam).result
      : stale
        ? play(text).result
        : result
    if (!now?.sim) return
    const undo = applyWritten({
      database,
      teamId,
      members,
      setTeamOpt,
      result: now,
      playedCadence: burstEvery,
      text,
      opener,
      timing,
      frameData,
      kqm: !!kqm,
      constellations: ownTeam.constellations,
    })
    if (undo) writer.onApplied(undo)
    inputRef.current?.blur()
    setFocused(false)
  }
  const canUse = pending && (stale || !!result?.sim)
  // a team without attacks or text: the field is the way in (roomy, its words and button shown);
  // attacks made another way: one quiet line until something is typed
  const fresh = !replaces && !text.trim()
  const useLabel = replaces
    ? t('teamOpt.writer.replace', 'Replace rotation')
    : t('teamOpt.writer.apply', 'Use this rotation')

  if (!editing)
    return (
      <Box
        sx={{
          ...insetSx,
          ...quickSx,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'stretch',
          minHeight: 48,
          // (the controls' line shows only on the side facing the rotation)
          overflow: 'hidden',
          '&:hover': { borderColor: tokens.hairlineStrong },
        }}
      >
        <ButtonBase
          component="div"
          onClick={writer.openWriter}
          disabled={disabled}
          aria-label={`${t('teamOpt.writer.edit', 'Edit rotation')}: ${applied}`}
          sx={{
            ...focusSx,
            '&&.Mui-focusVisible': { outlineOffset: -2 },
            ...quickSx,
            flex: `999 1 ${besideControls}px`,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            gap: 1.25,
            px: 1.75,
            py: 1.125,
            borderRadius: 'inherit',
            textAlign: 'left',
            cursor: 'pointer',
            '&:hover': { bgcolor: alpha(giTokens.parchment, 0.025) },
            '&:hover .rotation-edit, &.Mui-focusVisible .rotation-edit': {
              opacity: 0.9,
              color: 'text.primary',
            },
          }}
        >
          <RotationReadout
            text={applied}
            opener={opener}
            first={firstRotations(timing)}
            counted={openerCounted(timing)}
            names={names}
          />
          {editedByHand && (
            <Tooltip
              arrow
              title={t(
                'teamOpt.writer.handEditedTip',
                'Its attacks were changed by hand after the rotation was played. Changing the rotation or how many rotations count plays it again and replaces those changes (Undo stays possible for a few seconds).'
              )}
            >
              <Box
                component="span"
                sx={{
                  alignSelf: 'center',
                  flexShrink: 0,
                  ml: 'auto',
                  px: 0.75,
                  borderRadius: 999,
                  fontSize: 11.5,
                  fontWeight: 600,
                  lineHeight: '20px',
                  whiteSpace: 'nowrap',
                  color: tokens.gold,
                  border: `1px solid ${alpha(tokens.gold, 0.4)}`,
                }}
              >
                {t('teamOpt.writer.handEdited', 'Attacks edited')}
              </Box>
            </Tooltip>
          )}
          <EditRoundedIcon
            className="rotation-edit"
            sx={{
              ml: editedByHand ? 0 : 'auto',
              alignSelf: 'center',
              fontSize: 15,
              color: 'text.secondary',
              opacity: 0.4,
              flexShrink: 0,
              transition: 'opacity .12s, color .12s',
            }}
          />
        </ButtonBase>
        {/* (beside the line, not in it: setting it does not open the writer) */}
        {trailing && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              flex: '1 1 auto',
              gap: 0.25,
              maxWidth: '100%',
              px: 0.875,
              py: 0.625,
              ml: '-1px',
              mt: '-1px',
              borderLeft: hairline,
              borderTop: hairline,
            }}
          >
            {trailing}
          </Box>
        )}
      </Box>
    )

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <TextField
        multiline
        minRows={fresh ? 2 : 1}
        maxRows={8}
        fullWidth
        value={text}
        disabled={disabled}
        placeholder={exampleRotation(names.map((n) => n.name))}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            submit()
          } else if (e.key === 'Escape') {
            e.stopPropagation()
            inputRef.current?.blur()
          }
        }}
        inputRef={inputRef}
        inputProps={{
          spellCheck: false,
          'aria-label': t('teamOpt.writer.loop', 'Rotation'),
        }}
        sx={editorSx}
      />
      <Fold in={focused || fresh} unmountOnExit>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
          <WriterQuickRow
            members={members}
            constellations={team.constellations}
            onInsert={(word) =>
              insertWord(inputRef.current, text, word, setText)
            }
            sacrificial={sacHolders}
          />
          <OptionalSyntaxHint
            onInsert={(word) =>
              insertWord(inputRef.current, text, word, setText)
            }
          />
        </Box>
      </Fold>
      {(pending || fresh) && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 1,
            rowGap: 0.75,
          }}
        >
          <Box
            role="status"
            sx={{
              ...type.label,
              ...numSx,
              opacity: stale ? 0.55 : 1,
              transition: 'opacity .12s',
            }}
          >
            {result?.sim &&
              `${localizeDecimal((writtenSeconds(result) ?? 0).toFixed(1), i18n?.language)} s · ${t(
                'teamOpt.writer.hitCount',
                {
                  defaultValue: '{{count}} hits',
                  count: Math.round(writtenHits(result) * 10) / 10,
                }
              )}`}
          </Box>
          <Box sx={{ flexGrow: 1 }} />
          {isDraft && !!applied.trim() && (
            <Button
              size="small"
              variant="text"
              color="inherit"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setText(applied)}
              disabled={disabled}
              sx={{ color: 'text.secondary', ...quickSx }}
            >
              {t('teamOpt.writer.revertShort', 'Revert')}
            </Button>
          )}
          <Tooltip arrow title={canUse ? shortcut : ''}>
            <span>
              <Button
                size="small"
                variant="contained"
                disabled={disabled || !canUse}
                onMouseDown={(e) => e.preventDefault()}
                onClick={submit}
                sx={canUse && !disabled ? giCtaSx : undefined}
              >
                {useLabel}
              </Button>
            </span>
          </Tooltip>
        </Box>
      )}
      {pending && !!warnings.length && (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 0.25,
            opacity: stale ? 0.55 : 1,
          }}
        >
          <RotationWarnings
            warnings={warnings}
            unledCharges={result?.sim?.unledCharges}
            loop={{ text, setText }}
            disabled={disabled || stale}
          />
        </Box>
      )}
    </Box>
  )
}

/** The rotation in use, read as its steps: who acts (in their element's colour), then what */
export function RotationReadout({
  text,
  opener,
  first,
  counted,
  names,
}: {
  text: string
  opener: string
  /** Rotations counted from the start, else undefined */
  first?: number
  /** Whether the opener is counted (the first of them; else a setup before the start) */
  counted: boolean
  names: RotationMember[]
}) {
  const { t } = useTranslation('page_team')
  const parsed = useMemo(() => parseRotation(text, names), [text, names])
  const parsedOpener = useMemo(
    () => (opener.trim() ? parseRotation(opener, names) : undefined),
    [opener, names]
  )
  const openerSteps = parsedOpener?.steps ?? []
  // (what the saved text leaves out or plays otherwise, as the writer warns of it)
  const warnings = [
    ...(parsedOpener?.warnings ?? []).map((warning) =>
      t('teamOpt.writer.openerWarning', {
        defaultValue: 'Opener: {{warning}}',
        warning,
      })
    ),
    ...parsed.warnings,
  ]
  // (each step's actions as written, as the writer has them: a group or a repeat stays one)
  const written = useMemo(() => writtenStepTexts(text, names), [text, names])
  const openerWritten = useMemo(
    () => (opener.trim() ? writtenStepTexts(opener, names) : []),
    [opener, names]
  )
  const nameOf = (ck: CharacterKey) =>
    names.find((n) => n.characterKey === ck)?.name ?? ck
  // only fall back to plain text when no steps could be parsed at all
  if (!parsed.steps.length)
    return (
      <Box
        component="span"
        sx={{
          fontFamily: mono,
          fontSize: 14,
          lineHeight: 1.7,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          minWidth: 0,
        }}
      >
        {text}
      </Box>
    )
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1,
        rowGap: 0.75,
        minWidth: 0,
      }}
    >
      {!!openerSteps.length && (
        <>
          <Box
            component="span"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              columnGap: 1,
              rowGap: 0.5,
            }}
          >
            <Box component="span" sx={type.label}>
              {t('teamOpt.writer.opener', 'First rotation only')}
            </Box>
            {openerSteps.map((step, i) => (
              <Fragment key={i}>
                {i > 0 && <Arrow />}
                <Step
                  step={step}
                  written={openerWritten[i]}
                  name={nameOf(step.characterKey)}
                  muted={!counted}
                />
              </Fragment>
            ))}
          </Box>
          <Box
            aria-hidden
            sx={{ width: '1px', height: 18, bgcolor: tokens.hairlineStrong }}
          />
        </>
      )}
      {/* (the first rotation alone, counted from the start: the rotation is not played) */}
      {parsed.steps.map((step, i) => (
        <Fragment key={i}>
          {i > 0 && <Arrow />}
          <Step
            step={step}
            written={written[i]}
            name={nameOf(step.characterKey)}
            muted={first === 1 && counted && !!openerSteps.length}
          />
        </Fragment>
      ))}
      {parsed.loopsTo && (
        <>
          <Arrow />
          <Tooltip
            arrow
            title={t('teamOpt.writer.loopsTo', {
              defaultValue: 'Loops back to {{name}}',
              name: nameOf(parsed.loopsTo),
            })}
          >
            <Box
              component="span"
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.375,
                color: 'text.secondary',
              }}
            >
              <ReplayRoundedIcon sx={{ fontSize: 15 }} />
              <MemberAvatar characterKey={parsed.loopsTo} size={18} />
            </Box>
          </Tooltip>
        </>
      )}
      {!!warnings.length && (
        <Box
          component="span"
          role="status"
          sx={{
            flexBasis: '100%',
            display: 'grid',
            gap: 0.25,
            color: 'warning.main',
            fontSize: 12.5,
            lineHeight: 1.5,
            wordBreak: 'break-word',
          }}
        >
          {warnings.map((w, i) => (
            <Box
              key={`${i}:${w}`}
              component="span"
              sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5 }}
            >
              <WarningAmberRoundedIcon
                sx={{ fontSize: 15, flexShrink: 0, mt: '1px' }}
              />
              {w}
            </Box>
          ))}
        </Box>
      )}
    </Box>
  )
}

export function Arrow() {
  return (
    <Box
      component="span"
      aria-hidden
      sx={{ color: 'text.secondary', opacity: 0.5, fontSize: 13 }}
    >
      →
    </Box>
  )
}

/** One step: the member, then their actions in the writer's codes */
function Step({
  step,
  written,
  name,
  muted,
}: {
  step: RotationStep
  /** Its actions as written (`writtenStepTexts`); absent: as parsed */
  written?: string
  name: string
  muted?: boolean
}) {
  const codes = written
    ? writtenWords(written).map((w) => w.replace(/\s+/g, ' '))
    : step.actions.map(actionCode)
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'flex-start',
        columnGap: 0.625,
        minWidth: 0,
        lineHeight: '20px',
        opacity: muted ? 0.7 : 1,
      }}
    >
      <MemberAvatar characterKey={step.characterKey} size={20} />
      {/* (the name and its codes on one baseline: the two fonts sit differently in their boxes,
          so centred they drift apart on some systems, e.g. Consolas on Windows) */}
      <Box
        component="span"
        sx={{
          display: 'inline-flex',
          alignItems: 'baseline',
          flexWrap: 'wrap',
          columnGap: 0.625,
          rowGap: 0.25,
          minWidth: 0,
        }}
      >
        <Box
          component="span"
          sx={(theme) => ({
            color: laneColor(theme, step.characterKey),
            fontWeight: 650,
            fontSize: 13.5,
            whiteSpace: 'nowrap',
          })}
        >
          {name}
        </Box>
        {codes.map((code, j) => (
          <Box
            key={j}
            component="span"
            sx={{
              fontFamily: mono,
              fontSize: 13,
              fontWeight: 550,
              color: alpha(giTokens.parchment, 0.92),
              letterSpacing: '0.01em',
            }}
          >
            {code}
          </Box>
        ))}
      </Box>
    </Box>
  )
}

/**
 * The rotations a tab counts (Team optimize's, or KQM's own), on the page beside the rotation: the
 * steady pace (the default), or the first 1–6 from the start. Changing it plays the rotation in
 * use again with it (Undo as for using a rotation).
 */
export function RotationsSetting({
  teamId,
  members,
  setTeamOpt,
  writer,
  disabled,
  kqm,
  compact,
}: {
  /** KQM theorycrafting's settings, on its tab: its own rotation, at its constellations */
  kqm?: TeamOptKqm
  teamId: string
  members: TeamOptMember[]
  setTeamOpt: (update: TeamOptUpdate) => void
  writer: RotationWriterHandle
  disabled?: boolean
  /** A chip at the end of the rotation's line, its choices in a menu */
  compact?: boolean
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const rid = rotationIdOf(teamId, kqm)
  const applied = useAppliedRotation(rid)
  const { opener, timing, frameData } = useRotationSettings(rid)
  const names = useMemberNames(members)
  // (the tab's: the members' own constellations, or KQM's)
  const ownTeam = useSimTeam(members, kqm)
  const first = firstRotations(timing)
  // (undefined: the steady pace)
  const set = (rotations: number | undefined) => {
    const { rotations: _previous, ...rest } = timing
    apply(rotations === undefined ? rest : { ...rest, rotations })
  }
  // (counted from the start: the first rotation written apart is a setup played before the start,
  // not counted, or the first rotation)
  const setOpenerCounted = (counted: boolean) => {
    const { countOpener: _count, ...rest } = timing
    apply(counted ? { ...rest, countOpener: true } : rest)
  }
  const apply = (next: typeof timing) => {
    if (applied.trim()) {
      try {
        const result = simulateWritten({
          kqm: !!kqm,
          text: applied,
          opener,
          timing: next,
          burstEvery: tabBurstEvery(database, teamId, !!kqm),
          frameData,
          team: ownTeam,
          names,
          members,
          database,
          teamId,
          gender,
          openerWarning: (warning) => warning,
        })
        if (result?.sim) {
          const undo = applyWritten({
            database,
            teamId,
            members,
            setTeamOpt,
            result,
            text: applied,
            opener,
            timing: next,
            frameData,
            kqm: !!kqm,
            constellations: ownTeam.constellations,
            preserveDraft: true,
          })
          if (undo) writer.onApplied(undo)
          return
        }
      } catch {
        // (a rotation that does not play: the setting is still saved)
      }
    }
    saveRotationTiming(database, rid, next)
  }
  if (compact)
    return (
      <>
        <RotationsDropdown
          timing={timing}
          hasOpener={!!opener.trim()}
          onChange={apply}
          disabled={disabled}
          variant="pill"
        />
        <PlayerSkillDropdown
          timing={timing}
          onChange={apply}
          disabled={disabled}
          variant="pill"
        />
      </>
    )
  const steadyLabel = t('teamOpt.timing.steady', {
    defaultValue: 'Steady DPS (rot {{from}}–{{to}})',
    ...STEADY_RANGE,
  })
  const tip = <RotationsCountedTip steadyLabel={steadyLabel} />
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <FieldLabel tip={tip}>
        {t('teamOpt.timing.counted', 'Counted')}
      </FieldLabel>
      <Segmented
        size="small"
        aria-label={t('teamOpt.timing.counted', 'Counted')}
        value={first === undefined ? 'repeat' : 'start'}
        onChange={(key) => set(key === 'repeat' ? undefined : (first ?? 1))}
        options={[
          {
            value: 'repeat',
            label: steadyLabel,
            disabled,
          },
          {
            value: 'start',
            label: t('teamOpt.timing.fromStart', 'From the start'),
            disabled,
          },
        ]}
      />
      {first !== undefined && (
        <>
          <Typography component="span" sx={type.label}>
            {t('teamOpt.timing.first', 'First')}
          </Typography>
          <Segmented
            size="small"
            aria-label={t(
              'teamOpt.timing.rotationsFromStart',
              'Rotations from the start'
            )}
            value={String(first)}
            onChange={(key) => set(Number(key))}
            options={FIRST_ROTATIONS.map((n) => ({
              value: String(n),
              label: String(n),
              disabled,
            }))}
          />
          {!!opener.trim() && (
            <Tooltip
              arrow
              title={t(
                'teamOpt.timing.openerCountedTip',
                'Your “First rotation only” (in the rotation writer). Off (default): played before the start as a setup and not counted; its cooldowns, summons and auras carry into the rotations. On: it is the first rotation, and counted.'
              )}
            >
              <Box
                component="label"
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.25,
                  cursor: disabled ? 'default' : 'pointer',
                  whiteSpace: 'nowrap',
                  ...type.label,
                }}
              >
                <Checkbox
                  size="small"
                  checked={!!timing.countOpener}
                  disabled={disabled}
                  onChange={(_, checked) => setOpenerCounted(checked)}
                  sx={{ p: 0.5 }}
                />
                {t('teamOpt.timing.openerCounted', 'Opener counted')}
              </Box>
            </Tooltip>
          )}
        </>
      )}
    </Box>
  )
}
