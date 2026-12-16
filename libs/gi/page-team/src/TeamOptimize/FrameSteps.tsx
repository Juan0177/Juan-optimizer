import {
  type FrameData,
  flatActions,
  frameBaseKey,
  frameOverrides,
  openerActions,
  type ParsedRotation,
  playedProfile,
  type RotationAction,
  type RotationTimingSettings,
  type SimulationResult,
  seconds,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import HourglassBottomRoundedIcon from '@mui/icons-material/HourglassBottomRounded'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import { alpha, Box, Button, ButtonBase, Typography } from '@mui/material'
import { Fragment, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SelectFrame } from './FrameDataPanel'
import {
  caption,
  FrameFacts,
  frameSummary,
  line,
  type PlayedStep,
} from './FrameFacts'
import { MemberAvatar } from './MemberAvatar'
import { actionName, FramesInput } from './RotationTiming'
import { focusSx, memberName, numSx, Pill, rowHoverSx, type } from './ui'

export function FrameSteps({
  rotation,
  sim,
  timing,
  setTiming,
  frameData,
  selected,
  selectedStart,
  onSelect,
  onTimeline,
  onWrite,
  onCharacter,
  energy,
}: {
  rotation: ParsedRotation
  sim: SimulationResult
  timing: RotationTimingSettings
  setTiming: (s: RotationTimingSettings) => void
  frameData: FrameData
  selected?: number
  selectedStart?: number
  onSelect: SelectFrame
  onTimeline: () => void
  onWrite: () => void
  onCharacter: (member: CharacterKey, key: string) => void
  energy?: boolean
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const flat = flatActions(rotation)
  const opener = openerActions(rotation)
  const overrides = frameOverrides(rotation, timing.edits)
  const name = (ck: CharacterKey) => memberName(t, ck, gender)
  const starts = sim.rotationStarts?.length ? sim.rotationStarts : [sim.start]
  const setup = starts[0] > sim.start
  const bounds = setup ? [sim.start, ...starts] : starts
  const [pass, choose] = useState<number>()
  const selectedPass =
    selectedStart !== undefined
      ? bounds.filter((f) => f <= selectedStart).length - 1
      : -1
  const current =
    selectedPass >= 0
      ? selectedPass
      : Math.min(pass ?? bounds.length - 1, bounds.length - 1)
  const from = bounds[current]
  const to = bounds[current + 1] ?? sim.start + sim.frames
  const within = (f: number) => from <= f && f < to
  const steps = [...sim.actions, ...(sim.waits ?? [])]
    .filter((a) => within(a.start))
    .sort(
      (a, b) =>
        a.start - b.start ||
        (a.index ?? a.openerIndex ?? -1) - (b.index ?? b.openerIndex ?? -1)
    )
  const selectedRow =
    steps.find((a) => a.start === selectedStart && a.index === selected) ??
    (selected !== undefined
      ? steps.find((a) => a.index === selected)
      : undefined)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected === undefined && selectedStart === undefined) return
    const id = requestAnimationFrame(() =>
      ref.current?.scrollIntoView?.({ block: 'nearest' })
    )
    return () => cancelAnimationFrame(id)
  }, [selected, selectedStart])
  const change = (i: number, f?: number) => {
    const edits = { ...timing.edits }
    const target = flat[i]
    if (f === undefined || !target) delete edits[i]
    else
      edits[i] = {
        characterKey: target.characterKey,
        text: target.action.text,
        frames: f,
      }
    setTiming({ ...timing, edits })
  }
  const gaps: {
    at: number
    duration: number
    label: string
    wait?: boolean
  }[] = []
  for (const w of sim.stallSpans ?? [])
    if (within(w.t)) {
      const reason = w.energy
        ? t('teamOpt.frames.energy', 'Energy')
        : w.label.startsWith('swap ')
          ? t('teamOpt.frames.swapBlocked', 'Swap locked')
          : t('teamOpt.frames.readiness', 'Cooldown or resource')
      gaps.push({
        at: w.t,
        duration: w.frames,
        label: `${w.label} · ${reason}`,
        wait: true,
      })
    }
  for (const s of sim.swaps ?? [])
    if (within(s.start)) {
      if (s.cooldown)
        gaps.push({
          at: s.start - s.cooldown,
          duration: s.cooldown,
          label: t('teamOpt.frames.swapLock', 'Swap cooldown'),
          wait: true,
        })
      gaps.push({
        at: s.start,
        duration: s.frames,
        label: `${s.forced ? t('teamOpt.frames.autoSwap', 'Forced swap') : t('teamOpt.frames.into.swap', 'Swap')} → ${name(s.to)}`,
      })
    }
  for (const w of sim.optionalSkills ?? [])
    if (!w.played && within(w.t))
      gaps.push({
        at: w.t,
        duration: 0,
        label: t('teamOpt.frames.omitted', {
          defaultValue: '{{name}} skipped',
          name: `${name(w.characterKey)} ${w.text}`,
        }),
      })
  for (const w of sim.skippedOptionalBursts ?? [])
    if (within(w.t))
      gaps.push({
        at: w.t,
        duration: 0,
        label:
          t('teamOpt.frames.omitted', {
            defaultValue: '{{name}} skipped',
            name: `${name(w.characterKey)} Q`,
          }) +
          (w.cadence
            ? ` · ${t('teamOpt.frames.cadence', 'Burst frequency')}`
            : ''),
      })
  gaps.sort((a, b) => a.at - b.at)
  const notes = [
    ...new Set([
      ...rotation.warnings,
      ...sim.warnings,
      ...sim.notes.filter((n) => !n.startsWith('Waited ')),
    ]),
  ]
  const stalls = gaps
    .filter((g) => g.wait)
    .reduce((total, g) => total + g.duration, 0)
  const gapRow = (g: (typeof gaps)[number], i: number) => (
    <Box
      key={i}
      sx={{
        ...line,
        ...caption,
        px: 1.75,
        py: 0.5,
        color: g.wait ? 'warning.main' : 'text.secondary',
      }}
    >
      {g.wait && <HourglassBottomRoundedIcon sx={{ fontSize: 15 }} />}
      <Box sx={{ flex: 1 }}>{g.label}</Box>
      <Box sx={numSx}>{g.at - from} f</Box>
      {!!g.duration && (
        <Box sx={{ minWidth: 65, textAlign: 'right' }}>+{g.duration} f</Box>
      )}
    </Box>
  )
  const taken = new Set<(typeof gaps)[number]>()
  const renderGaps = (until: number) =>
    gaps
      .filter((g) => g.at <= until && !taken.has(g))
      .map((g, i) => {
        taken.add(g)
        return gapRow(g, i)
      })
  return (
    <>
      <Box sx={{ px: 1.75, pt: 1.25, pb: 0.75 }}>
        {bounds.length > 1 && (
          <Box sx={{ ...line, flexWrap: 'wrap', mb: 1, gap: 0.5 }}>
            <Typography sx={{ ...caption, mr: 0.5 }}>
              {t('teamOpt.frames.rotation', 'Rotation')}
            </Typography>
            {bounds.map((start, i) => (
              <Pill
                key={start}
                selected={current === i}
                onClick={() => {
                  onSelect()
                  choose(i)
                }}
                sx={{ minWidth: 32 }}
              >
                {setup && i === 0
                  ? t('teamOpt.frames.setup', 'Setup')
                  : i + (setup ? 0 : 1)}
              </Pill>
            ))}
          </Box>
        )}
        <Box sx={{ ...line, flexWrap: 'wrap' }}>
          <Typography sx={type.stat}>{seconds(to - from)} s</Typography>
          <Typography sx={caption}>{to - from} f</Typography>
          {!!stalls && (
            <Typography sx={{ ...caption, color: 'warning.main', ml: 'auto' }}>
              {t('teamOpt.frames.stalled', {
                defaultValue: '{{time}} s waiting',
                time: seconds(stalls),
              })}
            </Typography>
          )}
        </Box>
        <Typography sx={{ ...caption, mt: 0.5 }}>
          {energy
            ? t(
                'teamOpt.frames.replay',
                'Energy replay includes time spent waiting for Bursts. '
              )
            : null}
          {t(
            'teamOpt.frames.stepHelp',
            'Open a step to see its hits. Edit the frames to change this step in every repeat.'
          )}
        </Typography>
        {notes.length > 0 && (
          <Box
            component="details"
            sx={{
              ...caption,
              mt: 0.75,
              '& summary': {
                cursor: 'pointer',
                color: sim.warnings.length ? 'warning.main' : 'text.primary',
              },
            }}
          >
            <summary>
              {t('teamOpt.frames.notes', {
                defaultValue: 'Warnings and notes ({{n}})',
                n: notes.length,
              })}
            </summary>
            {notes.map((n) => (
              <Box key={n} sx={{ mt: 0.75 }}>
                {n}
              </Box>
            ))}
            <Button size="small" onClick={onWrite}>
              {t('teamOpt.frames.editText', 'Edit rotation text')}
            </Button>
          </Box>
        )}
      </Box>
      <Box
        sx={{
          ...line,
          ...caption,
          px: 1.75,
          py: 0.5,
          borderBlock: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Box sx={{ flex: 1 }}>{t('teamOpt.timing.action', 'Action')}</Box>
        <Box>{t('teamOpt.timing.start', 'Starts')}</Box>
        <Box sx={{ width: 84, textAlign: 'right', pr: 1 }}>
          {t('teamOpt.timing.frames', 'Frames')}
        </Box>
      </Box>
      {steps.map((a, i) => {
        const idx = a.index
        const action: RotationAction | undefined =
          idx !== undefined
            ? flat[idx]?.action
            : a.openerIndex !== undefined
              ? opener[a.openerIndex]?.action
              : sim.actionData?.[a.characterKey]?.[a.frameKey ?? '']?.action
        const profile = action && playedProfile(a, action)
        const isWait = action?.kind === 'wait'
        const editable = idx !== undefined && !!action
        const edited = idx !== undefined && idx in overrides
        const characterEdit =
          profile &&
          (frameData[a.characterKey]?.[profile.key] ??
            frameData[a.characterKey]?.[frameBaseKey(profile.key)])
        const changed = !!characterEdit
        const variant = profile?.variant ?? a.variant
        const expanded = a === selectedRow
        const def = a.defaultFrames ?? a.frames
        const title = a.energySkill
          ? t('teamOpt.frames.extraSkill', 'Skill for Energy')
          : (variant?.label ??
            (action
              ? actionName(t, action)
              : a.text === 'Entry'
                ? t('teamOpt.timing.entry', 'Entry (automatic)')
                : a.text))
        const previous = steps[i - 1]
        const newTurn = !previous || previous.characterKey !== a.characterKey
        const start = a.start - from
        const summary = profile && frameSummary(t, profile.trace)
        const gap =
          previous &&
          a.start -
            previous.start -
            previous.frames -
            (previous.trace?.extension ?? 0) -
            gaps
              .filter((g) => g.at >= previous.start && g.at < a.start)
              .reduce((sum, g) => sum + g.duration, 0)
        return (
          <Fragment
            key={`${a.start}-${a.index ?? a.openerIndex}-${a.characterKey}-${a.text}`}
          >
            {renderGaps(a.start)}
            {gap > 0 && (
              <Box sx={{ ...caption, px: 1.75, color: 'warning.main' }}>
                {t('teamOpt.frames.lock', {
                  defaultValue: 'Remaining animation or entry · {{frames}} f',
                  frames: gap,
                })}
              </Box>
            )}
            {newTurn && (
              <Box sx={{ ...line, px: 1.75, pt: 1.25, pb: 0.5 }}>
                <MemberAvatar characterKey={a.characterKey} size={23} />
                <Typography sx={{ ...type.body, fontWeight: 650 }}>
                  {name(a.characterKey)}
                </Typography>
              </Box>
            )}
            <Box
              ref={expanded ? ref : undefined}
              sx={(theme) => ({
                bgcolor: expanded
                  ? alpha(theme.palette.primary.main, 0.065)
                  : undefined,
                boxShadow: expanded
                  ? `inset 3px 0 ${theme.palette.primary.main}`
                  : undefined,
              })}
            >
              <Box sx={{ ...line, pr: 1.75, gap: 0.5 }}>
                <ButtonBase
                  aria-expanded={expanded}
                  aria-label={`${name(a.characterKey)} ${a.text} · ${start} f`}
                  onClick={() => {
                    choose(current)
                    if (expanded) onSelect()
                    else onSelect(idx, a.start)
                  }}
                  sx={{
                    ...line,
                    ...focusSx,
                    ...rowHoverSx,
                    gap: 0.5,
                    flex: 1,
                    px: 1,
                    py: 0.75,
                    minHeight: 46,
                    textAlign: 'left',
                  }}
                >
                  <ExpandMoreRoundedIcon
                    sx={{
                      fontSize: 17,
                      transform: expanded ? 'rotate(180deg)' : 'none',
                      color: 'text.secondary',
                    }}
                  />
                  <Box sx={{ minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
                    <Box sx={{ fontSize: 13.5, lineHeight: 1.35 }}>
                      <Box component="strong" sx={{ mr: 0.75, ...numSx }}>
                        {a.text}
                      </Box>
                      {title !== a.text && title}
                    </Box>
                    {variant?.mode && <Box sx={caption}>{variant.mode}</Box>}
                    {summary && (
                      <Box sx={{ ...caption, fontSize: 12 }}>{summary}</Box>
                    )}
                    {(changed || edited) && (
                      <Box
                        sx={{
                          ...caption,
                          color: 'primary.main',
                          fontWeight: 650,
                        }}
                      >
                        {edited
                          ? t('teamOpt.frames.stepEdited', {
                              defaultValue: 'Step edit · was {{n}} f',
                              n: def,
                            })
                          : t('teamOpt.frames.characterEdit', 'Character edit')}
                      </Box>
                    )}
                  </Box>
                  <Box sx={{ ...caption, textAlign: 'right' }}>
                    <Box sx={{ color: 'text.primary' }}>{start} f</Box>
                    {seconds(start)} s
                  </Box>
                </ButtonBase>
                {editable ? (
                  <FramesInput
                    value={a.frames}
                    defaultValue={def}
                    min={isWait ? 0 : 1}
                    onChange={(v) => change(idx, v === def ? undefined : v)}
                    label={`${a.text} ${t('teamOpt.timing.frames', 'Frames')}`}
                  />
                ) : (
                  <Box
                    sx={{ ...caption, width: 84, textAlign: 'right', pr: 1 }}
                  >
                    {a.frames} f
                  </Box>
                )}
              </Box>
              {expanded && (
                <Box sx={{ px: 2, pb: 1.25, pt: 0.5, ...caption }}>
                  {profile && (
                    <FrameFacts
                      profile={profile}
                      frames={characterEdit?.frames ?? profile.trace.frames}
                      step={a}
                      edited={!!changed || edited}
                    />
                  )}
                  {isWait && <Box>{waitReason(t, action, a)}</Box>}
                  {a.openerIndex !== undefined && (
                    <Box>
                      {t(
                        'teamOpt.frames.opener',
                        'This step belongs to the opener. Edit it in the opener text.'
                      )}
                    </Box>
                  )}
                  <Box sx={{ ...line, flexWrap: 'wrap', mt: 0.75, gap: 0.5 }}>
                    {edited && (
                      <Button
                        size="small"
                        color="inherit"
                        startIcon={<RestartAltIcon />}
                        onClick={() => change(idx)}
                      >
                        {t('teamOpt.timing.resetOne', {
                          defaultValue: 'Reset to {{frames}} frames',
                          frames: def,
                        })}
                      </Button>
                    )}
                    {profile && (
                      <Button
                        size="small"
                        variant="outlined"
                        color="inherit"
                        onClick={() => onCharacter(a.characterKey, profile.key)}
                      >
                        {t('teamOpt.frames.characterLink', 'Character frames')}
                      </Button>
                    )}
                    {idx !== undefined && (
                      <Button size="small" onClick={onTimeline}>
                        {t('teamOpt.frames.timelineLink', 'View on timeline')}
                      </Button>
                    )}
                    {(isWait ||
                      action?.manChaiDelay ||
                      profile?.trace.manChai) && (
                      <Button size="small" onClick={onWrite}>
                        {t('teamOpt.frames.editText', 'Edit rotation text')}
                      </Button>
                    )}
                  </Box>
                </Box>
              )}
            </Box>
          </Fragment>
        )
      })}
      {renderGaps(Number.POSITIVE_INFINITY)}
    </>
  )
}

function waitReason(
  t: ReturnType<typeof useTranslation>['t'],
  action: RotationAction,
  step: PlayedStep
) {
  if (action.shard)
    return t(
      'teamOpt.frames.shardWait',
      'Picks up a Crystallize shard at this point.'
    )
  if (action.outOfRange)
    return t(
      'teamOpt.frames.outWait',
      'Mizuki spends this time outside cloud range.'
    )
  if (action.walk)
    return t(
      'teamOpt.frames.walkWait',
      'WK walks for 1 frame by default and restarts the string at N1. Write WK12f to walk for 12 frames.'
    )
  return [
    step.during,
    t(
      'teamOpt.frames.idleWait',
      'W1 waits for 60 frames and keeps the normal string. The next action still has to wait for the previous animation to allow it.'
    ),
  ]
    .filter(Boolean)
    .join(' · ')
}
