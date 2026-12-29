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
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { simText, useSimText } from '@genshin-optimizer/gi/i18n'
import HourglassBottomRoundedIcon from '@mui/icons-material/HourglassBottomRounded'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import TimelineRoundedIcon from '@mui/icons-material/TimelineRounded'
import TuneRoundedIcon from '@mui/icons-material/TuneRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Tooltip,
  Typography,
} from '@mui/material'
import { Fragment, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SelectFrame } from './FrameDataPanel'
import { FrameFacts, type PlayedStep } from './FrameFacts'
import {
  caption,
  FrameCode,
  FrameHeading,
  FrameSplit,
  frameRow,
  line,
} from './FrameLayout'
import type { HitLabel } from './hitLabel'
import { laneColor } from './laneColors'
import { MemberAvatar } from './MemberAvatar'
import { AnimatedNumber } from './motion'
import { lateText, leftOutText } from './playerSkillText'
import { actionName, FramesInput, seconds } from './RotationTiming'
import { focusSx, memberName, numSx, Pill, type } from './ui'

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
  hitLabel,
}: {
  hitLabel: HitLabel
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
  const simText = useSimText()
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
  const lateBy = (frames: number) =>
    t('teamOpt.frames.lateBy', { defaultValue: '{{frames}} f late', frames })
  const gaps: {
    at: number
    duration: number
    label: string
    /** Why it was pressed late */
    why?: string
    wait?: boolean
    /** Written, but too late to be played */
    missed?: boolean
  }[] = []
  for (const w of sim.stallSpans ?? [])
    if (within(w.t)) {
      const reason = w.energy
        ? t('teamOpt.frames.energy', 'Energy')
        : w.stamina
          ? t('teamOpt.frames.stamina', 'Stamina')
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
      const late = s.late ?? 0
      if (s.cooldown)
        gaps.push({
          at: s.start - late - s.cooldown,
          duration: s.cooldown,
          label: t('teamOpt.frames.swapLock', 'Swap cooldown'),
          wait: true,
        })
      gaps.push({
        at: s.start - late,
        duration: s.frames + late,
        label: [
          `${s.forced ? t('teamOpt.frames.autoSwap', 'Forced swap') : t('teamOpt.frames.into.swap', 'Swap')} → ${name(s.to)}`,
          late && lateBy(late),
        ]
          .filter(Boolean)
          .join(' · '),
        why: lateText(t, s),
      })
    }
  // (its last ones come as the next rotation begins)
  const firstKept = (sim.rotationFrames?.length ?? 0) - starts.length
  const isShown = (played: number) =>
    bounds.length === 1 || played - firstKept + (setup ? 1 : 0) === current
  for (const o of sim.leftOut ?? [])
    if (isShown(o.rotation))
      gaps.push({
        at: o.t,
        duration: 0,
        label: leftOutText(t, o, name),
        missed: true,
      })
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
        px: 1.5,
        py: 0.5,
        color: g.wait || g.missed ? 'warning.main' : 'text.secondary',
      }}
    >
      {g.wait && <HourglassBottomRoundedIcon sx={{ fontSize: 15 }} />}
      <Tooltip arrow placement="top" title={g.why ?? ''}>
        <Box sx={{ flex: 1 }}>{g.label}</Box>
      </Tooltip>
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

  const first = selectedRow ?? steps[0]
  const pick = (a: PlayedStep) => {
    choose(current)
    onSelect(a.index, a.start)
  }
  const describe = (a: PlayedStep) => {
    const idx = a.index
    const action: RotationAction | undefined =
      idx !== undefined
        ? flat[idx]?.action
        : a.openerIndex !== undefined
          ? opener[a.openerIndex]?.action
          : sim.actionData?.[a.characterKey]?.[a.frameKey ?? '']?.action
    const profile = action && playedProfile(a, action)
    const variant = profile?.variant ?? a.variant
    const characterEdit =
      profile &&
      (frameData[a.characterKey]?.[profile.key] ??
        frameData[a.characterKey]?.[frameBaseKey(profile.key)])
    const edited = idx !== undefined && idx in overrides
    const title = a.energySkill
      ? t('teamOpt.frames.extraSkill', 'Skill for Energy')
      : a.shardDash
        ? t('teamOpt.timing.shardDash', 'Dash to a Crystallize shard')
        : ((variant?.label && simText(variant.label)) ??
          (action
            ? actionName(t, action)
            : a.text === 'Entry'
              ? t('teamOpt.timing.entry', 'Entry (automatic)')
              : a.text))
    const def = a.defaultFrames ?? a.frames
    const input = (large = false) =>
      idx !== undefined && action ? (
        <FramesInput
          large={large}
          value={a.frames}
          defaultValue={def}
          min={action.kind === 'wait' ? 0 : 1}
          onChange={(v) => change(idx, v === def ? undefined : v)}
          label={
            large
              ? t('teamOpt.frames.duration', 'Step duration')
              : `${a.text} ${t('teamOpt.timing.frames', 'Frames')}`
          }
        />
      ) : undefined
    return {
      action,
      profile,
      characterEdit,
      variant,
      title,
      edited,
      def,
      input,
    }
  }
  const detail = (a: PlayedStep) => {
    const {
      action,
      profile,
      characterEdit,
      variant,
      title,
      edited,
      def,
      input,
    } = describe(a)
    return (
      <>
        <FrameHeading
          member={a.characterKey}
          frames={a.frames}
          control={input(true)}
          title={[a.text, title !== a.text && title]
            .filter(Boolean)
            .join(' · ')}
          sub={[
            name(a.characterKey),
            variant?.mode && simText(variant.mode),
            t('teamOpt.frames.startsAt', {
              defaultValue: 'Starts at {{n}} f',
              n: a.start - from,
            }),
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        {!!a.late && (
          <Typography sx={{ ...caption, mb: 1.5 }}>
            {lateText(t, a)}.
          </Typography>
        )}
        {edited && (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1 }}>
            <Button
              size="small"
              color="inherit"
              startIcon={<RestartAltIcon />}
              onClick={() => change(a.index!)}
            >
              {t('teamOpt.timing.resetOne', {
                defaultValue: 'Reset to {{frames}} frames',
                frames: def,
              })}
            </Button>
          </Box>
        )}
        {profile && (
          <FrameFacts
            hitLabel={hitLabel}
            member={a.characterKey}
            profile={profile}
            frames={characterEdit?.frames ?? profile.trace.frames}
            step={a}
            edited={!!characterEdit || edited}
          />
        )}
        {action?.kind === 'wait' && (
          <Typography sx={type.body}>{waitReason(t, action, a)}</Typography>
        )}
        {a.openerIndex !== undefined && (
          <Typography sx={caption}>
            {opener[a.openerIndex]
              ? t(
                  'teamOpt.frames.opener',
                  'This step belongs to the opener. Edit it in the opener text.'
                )
              : t(
                  'teamOpt.frames.firstEmpty',
                  'The fight starts with no Energy: the first rotation goes without its Bursts. Write an opener to play it your way.'
                )}
          </Typography>
        )}
        <Box sx={{ ...line, flexWrap: 'wrap', mt: 2 }}>
          {profile && (
            <Button
              variant="outlined"
              color="inherit"
              startIcon={<TuneRoundedIcon />}
              onClick={() => onCharacter(a.characterKey, profile.key)}
            >
              {t('teamOpt.frames.characterLink', 'Character frames')}
            </Button>
          )}
          {a.index !== undefined && (
            <Button
              color="inherit"
              startIcon={<TimelineRoundedIcon />}
              onClick={() => {
                pick(a)
                onTimeline()
              }}
            >
              {t('teamOpt.frames.timelineLink', 'View on timeline')}
            </Button>
          )}
          {(action?.kind === 'wait' ||
            action?.manChaiDelay ||
            profile?.trace.manChai ||
            a.openerIndex !== undefined) && (
            <Button size="small" onClick={onWrite}>
              {t('teamOpt.frames.editText', 'Edit rotation text')}
            </Button>
          )}
        </Box>
      </>
    )
  }
  return (
    <>
      <Box
        sx={{
          display: { xs: selectedRow ? 'none' : 'block', md: 'block' },
          px: { xs: 1.75, md: 3 },
          py: 1.75,
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        <Box
          sx={{
            ...line,
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            mb: 1.5,
          }}
        >
          <Box sx={{ ...line, flexWrap: 'wrap', gap: 1.5 }}>
            <Typography sx={type.stat}>
              <AnimatedNumber
                value={to - from}
                format={(n) => `${seconds(n)} s`}
                duration={380}
                reserve="start"
              />
            </Typography>
            <Box sx={caption}>{to - from} f</Box>
            {!!stalls && (
              <Box
                sx={{ ...line, ...caption, gap: 0.5, color: 'warning.main' }}
              >
                <HourglassBottomRoundedIcon sx={{ fontSize: 16 }} />
                {t('teamOpt.frames.stalled', {
                  defaultValue: '{{time}} s waiting',
                  time: seconds(stalls),
                })}
              </Box>
            )}
            {energy && (
              <Box sx={caption}>
                {t('teamOpt.frames.energyReplay', 'Energy replay')}
              </Box>
            )}
          </Box>
          {bounds.length > 1 && (
            <Box sx={{ ...line, flexWrap: 'wrap', gap: 0.5 }}>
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
        </Box>
        <Box
          sx={{
            position: 'relative',
            height: { xs: 24, md: 34 },
            borderRadius: 1,
            bgcolor: 'action.hover',
            overflow: 'hidden',
          }}
        >
          {steps.map((a) => {
            const span =
              (100 * (a.frames + (a.trace?.extension ?? 0))) /
              Math.max(1, to - from)
            const label = `${name(a.characterKey)} ${a.text} · ${a.frames} f`
            return (
              <Tooltip
                key={`${a.start}-${a.index ?? a.openerIndex}-${a.text}`}
                title={label}
                arrow
              >
                <ButtonBase
                  aria-label={t('teamOpt.frames.jumpTo', {
                    defaultValue: 'Jump to {{label}}',
                    label,
                  })}
                  tabIndex={-1}
                  onClick={() => pick(a)}
                  sx={(theme) => {
                    const color = laneColor(theme, a.characterKey)
                    return {
                      ...numSx,
                      position: 'absolute',
                      insetBlock: 0,
                      left: `${((a.start - from) * 100) / Math.max(1, to - from)}%`,
                      width: `max(1px, calc(${span}% - 2px))`,
                      bgcolor: alpha(color, a === first ? 0.56 : 0.22),
                      boxShadow:
                        a === first
                          ? `inset 0 0 0 1.5px ${theme.palette.primary.main}`
                          : undefined,
                      borderRadius: 0.75,
                      fontWeight: 650,
                      fontSize: 12,
                      overflow: 'hidden',
                      '&:hover': { bgcolor: alpha(color, 0.5) },
                    }
                  }}
                >
                  {span > Math.max(3, a.text.length * 1.1) && (
                    <Box
                      sx={{
                        display: {
                          xs: span < 10 ? 'none' : 'block',
                          md: 'block',
                        },
                      }}
                    >
                      {a.text}
                    </Box>
                  )}
                </ButtonBase>
              </Tooltip>
            )
          })}
        </Box>
      </Box>
      <FrameSplit
        active={!!selectedRow}
        identity={
          first &&
          `${current}-${first.index ?? first.openerIndex}-${first.text}`
        }
        back={() => onSelect()}
        detail={first ? detail(first) : null}
        list={
          <>
            <Box
              sx={{
                ...line,
                ...caption,
                px: 2.5,
                py: 1.25,
                borderBottom: 1,
                borderColor: 'divider',
              }}
            >
              <Box sx={{ flex: 1 }}>{t('teamOpt.timing.action', 'Action')}</Box>
              <Box>{t('teamOpt.timing.start', 'Starts')}</Box>
              <Box sx={{ width: 72, textAlign: 'right', pr: 0.5 }}>
                {t('teamOpt.timing.frames', 'Frames')}
              </Box>
            </Box>
            <Box
              sx={{
                minHeight: 0,
                overflowY: 'auto',
                overscrollBehavior: 'contain',
                px: 1,
                py: 0.75,
                flex: 1,
              }}
            >
              {steps.map((a, i) => {
                const { title, characterEdit, edited, input } = describe(a)
                const previous = steps[i - 1]
                const gap =
                  previous &&
                  a.start -
                    (a.late ?? 0) -
                    previous.start -
                    previous.frames -
                    (previous.trace?.extension ?? 0) -
                    gaps
                      .filter((g) => g.at >= previous.start && g.at < a.start)
                      .reduce((sum, g) => sum + g.duration, 0)
                const start = a.start - from
                return (
                  <Fragment
                    key={`${a.start}-${a.index ?? a.openerIndex}-${a.characterKey}-${a.text}`}
                  >
                    {renderGaps(a.start)}
                    {gap > 0 && (
                      <Box sx={{ ...caption, px: 1.5, color: 'warning.main' }}>
                        {t('teamOpt.frames.lock', {
                          defaultValue:
                            'Remaining animation or entry · {{frames}} f',
                          frames: gap,
                        })}
                      </Box>
                    )}
                    {(!previous ||
                      previous.characterKey !== a.characterKey) && (
                      <Box sx={{ ...line, px: 1.5, pt: 1, pb: 0.75 }}>
                        <MemberAvatar characterKey={a.characterKey} size={24} />
                        <Typography sx={{ ...type.body, fontWeight: 650 }}>
                          {name(a.characterKey)}
                        </Typography>
                      </Box>
                    )}
                    <Box
                      ref={a === selectedRow ? ref : undefined}
                      sx={frameRow(first === a)}
                    >
                      <ButtonBase
                        aria-pressed={first === a}
                        aria-label={`${name(a.characterKey)} ${a.text} · ${start} f`}
                        onClick={() => pick(a)}
                        sx={{
                          ...line,
                          ...focusSx,
                          flex: 1,
                          textAlign: 'left',
                          minHeight: 44,
                        }}
                      >
                        <FrameCode edited={!!characterEdit || edited}>
                          {a.text}
                        </FrameCode>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography noWrap sx={{ fontSize: 13.5 }}>
                            {title !== a.text && title}
                          </Typography>
                          {characterEdit && (
                            <Box
                              sx={{
                                ...caption,
                                color: 'primary.main',
                                fontSize: 11,
                              }}
                            >
                              {t(
                                'teamOpt.frames.characterEdit',
                                'Character edit'
                              )}
                            </Box>
                          )}
                          {!!a.late && (
                            <Box sx={{ ...caption, fontSize: 11 }}>
                              {lateBy(a.late)}
                            </Box>
                          )}
                        </Box>
                        <Box sx={caption}>{start} f</Box>
                      </ButtonBase>
                      <Box
                        sx={{
                          width: 72,
                          textAlign: 'right',
                          ...numSx,
                          '& .MuiInputBase-root': { width: '100%' },
                        }}
                      >
                        {input() ?? <Box sx={caption}>{a.frames} f</Box>}
                      </Box>
                    </Box>
                  </Fragment>
                )
              })}
              {renderGaps(Number.POSITIVE_INFINITY)}
            </Box>
            <Box
              sx={{
                ...caption,
                px: 2.5,
                py: 1.25,
                borderTop: 1,
                borderColor: 'divider',
              }}
            >
              <Box sx={{ ...line, justifyContent: 'space-between' }}>
                {t('teamOpt.frames.units', '60 f = 1 s')}
                {!!Object.keys(overrides).length && (
                  <Button
                    size="small"
                    color="inherit"
                    startIcon={<RestartAltIcon />}
                    onClick={() => setTiming({ ...timing, edits: {} })}
                  >
                    {t('teamOpt.frames.resetSteps', 'Reset steps')}
                  </Button>
                )}
              </Box>
              {notes.length > 0 && (
                <Box
                  component="details"
                  sx={{
                    ...caption,
                    mt: 0.5,
                    maxHeight: 120,
                    overflowY: 'auto',
                    '& summary': {
                      cursor: 'pointer',
                      color: sim.warnings.length
                        ? 'warning.main'
                        : 'text.primary',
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
                      {simText(n)}
                    </Box>
                  ))}
                  <Button size="small" onClick={onWrite}>
                    {t('teamOpt.frames.editText', 'Edit rotation text')}
                  </Button>
                </Box>
              )}
            </Box>
          </>
        }
      />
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
    step.during && simText(step.during),
    t(
      'teamOpt.frames.idleWait',
      'W1 waits for 60 frames and keeps the normal string. The next action still has to wait for the previous animation to allow it.'
    ),
  ]
    .filter(Boolean)
    .join(' · ')
}
