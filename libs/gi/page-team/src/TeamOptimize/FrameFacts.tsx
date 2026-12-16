import type {
  FrameKind,
  FrameProfile,
  FrameTrace,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import { alpha, Box, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { actionName } from './RotationTiming'
import { numSx, type } from './ui'

export type PlayedStep = SimulationResult['actions'][number]

export const caption = {
  ...type.label,
  ...numSx,
  lineHeight: 1.5,
  overflowWrap: 'anywhere',
} as const
export const line = {
  display: 'flex',
  alignItems: 'center',
  gap: 1,
  minWidth: 0,
} as const

export function cancelName(
  t: ReturnType<typeof useTranslation>['t'],
  kind: FrameKind
) {
  switch (kind) {
    case 'normal':
      return t('teamOpt.frames.into.normal', 'Normal attack')
    case 'charged':
      return t('teamOpt.frames.into.charged', 'Charged attack')
    case 'wait':
      return t('teamOpt.frames.into.wait', 'Wait')
    case 'swap':
      return t('teamOpt.frames.into.swap', 'Swap')
    default:
      return actionName(t, { kind, text: '' })
  }
}

export function damageTimes(trace: FrameTrace) {
  return trace.hits
    .filter((h) => h.pause === undefined)
    .sort((a, b) => a.at - b.at)
}

export function frameSummary(
  t: ReturnType<typeof useTranslation>['t'],
  trace: FrameTrace
) {
  const hits = damageTimes(trace)
  const lag = trace.hits.reduce((n, h) => n + (h.pause ?? 0), 0)
  const first = hits[0]
  if (!first) return undefined
  const times =
    hits
      .slice(0, 4)
      .map((h) => h.at)
      .join(' · ') + (hits.length > 4 ? ' …' : '')
  return [
    t('teamOpt.frames.hitsAt', { defaultValue: 'Hits at {{times}} f', times }),
    lag
      ? t('teamOpt.frames.lagTotal', { defaultValue: '{{lag}} f hitlag', lag })
      : first.travel !== undefined
        ? t('teamOpt.frames.travelTime', {
            defaultValue: '{{flight}} f flight',
            flight: first.travel,
          })
        : null,
  ]
    .filter(Boolean)
    .join('  ·  ')
}

export function FrameFacts({
  profile,
  frames,
  step,
  edited,
}: {
  profile: FrameProfile
  frames: number
  step?: PlayedStep
  edited?: boolean
}) {
  const { t } = useTranslation('page_team')
  const { trace, action, source } = profile
  const {
    next,
    normalStarts: starts,
    delays,
    cooldown,
    windups,
    lastNormal,
    droplets,
  } = trace
  const hits = damageTimes(trace)
  const pauses = trace.hits
    .filter((h) => h.pause !== undefined)
    .sort((a, b) => a.at - b.at)
  const end = step?.defaultFrames ?? frames
  const last = starts?.at(-1)
  const base =
    lastNormal &&
    (next && step
      ? (lastNormal.into[next] ?? lastNormal.frames)
      : lastNormal.frames)
  const total = step ? end : trace.frames
  const original =
    step && next ? (trace.framesInto[next] ?? trace.frames) : trace.frames
  const pause = last && base !== undefined ? original - last.offset - base : 0
  const segments =
    starts?.slice(1).map((n, i) => n.offset - starts![i].offset) ?? []
  const formula =
    last &&
    base !== undefined &&
    total === original &&
    pause >= 0 &&
    (!step || next !== 'wait') &&
    (segments.length || pause) &&
    !(!step && edited) &&
    !windups.some((w) => w.frames)
  const cancel = step?.frames ?? frames
  const stop = cancel + (step ? (trace.extension ?? 0) : 0)
  const scale = Math.max(
    1,
    stop,
    ...hits.map((h) => h.at),
    ...pauses.map((h) => h.at + (h.pause ?? 0))
  )
  const pct = (n: number) => `${(100 * n) / scale}%`
  const speed = [...new Set(trace.speed.map((n) => Math.round(n * 100)))]
  const title =
    step && next
      ? trace.walk
        ? t('teamOpt.frames.walkCancel', 'Walk')
        : cancelName(t, next)
      : undefined
  const scope = profile.setup
    ? t('teamOpt.frames.after', {
        defaultValue: 'After {{setup}}',
        setup: profile.setup,
      })
    : undefined
  const lineItems = [
    starts?.length
      ? t('teamOpt.frames.swings', {
          defaultValue: 'Swing starts · {{sequence}}',
          sequence: starts
            .map((n) => `N${n.index + 1} +${n.offset}`)
            .join('  →  '),
        })
      : '',
    trace.stringLength &&
    starts?.length &&
    (starts[0].index > 0 || starts.some((n, i) => i > 0 && n.index === 0))
      ? t('teamOpt.frames.continuation', {
          defaultValue:
            'This {{size}}-attack string continues until it wraps to N1. A walk or a swap resets it.',
          size: trace.stringLength,
        })
      : '',
    ...windups.map((w) =>
      w.frames < 0
        ? t('teamOpt.frames.skipWindup', {
            defaultValue: 'Windup shortened by {{frames}} f at +{{at}} f',
            frames: -w.frames,
            at: w.at,
          })
        : t('teamOpt.frames.windup', {
            defaultValue: 'Windup at +{{at}} f · {{frames}} f before release',
            ...w,
          })
    ),
    droplets &&
      t('teamOpt.frames.droplets', {
        defaultValue:
          '{{n}} droplets · 3 f to collect, {{duration}} f to charge, {{channel}} f of judgment',
        n: droplets.count,
        duration: droplets.evaluation,
        channel: droplets.channel,
      }),
    speed.some(Boolean) &&
      t('teamOpt.frames.speed', {
        defaultValue: 'Normal attack speed bonus · {{speed}}%',
        speed: speed.join('% → '),
      }),
    trace.manChai !== undefined &&
      t('teamOpt.frames.manChai', {
        defaultValue:
          'Man Chai returns {{delay}} f after +{{at}} f if sent. Use [man_chai_delay=40] on Q or a Skill plunge to change the return. The plunge needs Wushou Stance and more than 50% HP.',
        delay: trace.manChai,
        at: action.kind === 'burst' ? 61 : 33,
      }),
    cooldown &&
      t('teamOpt.frames.cooldown', {
        defaultValue:
          'Base cooldown · {{length}} f starting at +{{at}} f, before resets or reductions',
        length: cooldown.frames,
        at: cooldown.delay ?? 0,
      }),
    trace.dynamic &&
      t(
        'teamOpt.frames.dynamic',
        'The channel can last longer if the character gains resources during it.'
      ),
    trace.walkFrames !== undefined &&
      t('teamOpt.frames.walkAt', {
        defaultValue: 'Walk cancel at +{{at}} f',
        at: trace.walkFrames,
      }),
    step &&
      trace.extension &&
      t('teamOpt.frames.extension', {
        defaultValue:
          'Triggered hitlag added another {{frames}} f to the play.',
        frames: trace.extension,
      }),
  ]
  return (
    <Box sx={{ display: 'grid', gap: 0.75, ...caption }}>
      {step && title && (
        <Typography
          sx={{
            ...numSx,
            fontSize: 14,
            fontWeight: 650,
            color: 'text.primary',
          }}
        >
          {t('teamOpt.frames.cancelAt', {
            defaultValue: '{{action}} → {{next}} at frame {{time}}',
            action: step.text,
            next: title,
            time: stop,
          })}
        </Typography>
      )}
      {step && (
        <Box>
          {t('teamOpt.frames.fullVsCancel', {
            defaultValue:
              'Full length {{length}} f · {{cancel}} f before step edits',
            length: frames,
            cancel: end,
          })}
          {frames !== trace.frames && (
            <>
              {' '}
              ·{' '}
              {t('teamOpt.frames.kitLength', {
                defaultValue: 'Kit length {{n}} f',
                n: trace.frames,
              })}
            </>
          )}
          {cancel !== end && (
            <>
              {' '}
              ·{' '}
              {t('teamOpt.frames.stepChange', {
                defaultValue: 'Changed to {{n}} f here',
                n: cancel,
              })}
            </>
          )}
        </Box>
      )}
      {scope && !step && <Box>{scope}</Box>}
      {formula ? (
        <Box sx={{ fontSize: 14, fontWeight: 600, color: 'text.primary' }}>
          {[...segments, base].join(' + ')}
          {pause > 0 && (
            <>
              {' '}
              +{' '}
              {t('teamOpt.frames.lagTotal', {
                defaultValue: '{{lag}} f hitlag',
                lag: pause,
              })}
            </>
          )}{' '}
          = {total} f
        </Box>
      ) : null}
      {lineItems.map((item) => (item ? <Box key={item}>{item}</Box> : null))}
      {(hits.length > 0 || pauses.length > 0) && (
        <Box sx={{ pt: 0.25 }}>
          <Box sx={{ ...line, justifyContent: 'space-between' }}>
            <Box>{t('teamOpt.frames.fromPress', 'Frames from the press')}</Box>
            <Box>
              {t('teamOpt.frames.nextAt', {
                defaultValue: '{{time}} f to move on',
                time: stop,
              })}
            </Box>
          </Box>
          <Box
            aria-hidden
            sx={(theme) => ({
              height: 14,
              my: 0.75,
              position: 'relative',
              bgcolor: alpha(theme.palette.text.primary, 0.09),
              borderRadius: 1,
            })}
          >
            <Box
              sx={(theme) => ({
                width: pct(stop),
                height: '100%',
                borderRadius: 1,
                bgcolor: alpha(theme.palette.info.main, 0.24),
                borderRight: '2px solid',
                borderColor: 'info.main',
              })}
            />
            {pauses.map((h) => (
              <Box
                key={h.id}
                sx={{
                  position: 'absolute',
                  top: 0,
                  left: pct(h.at),
                  height: '100%',
                  width: pct(h.pause ?? 0),
                  bgcolor: 'warning.main',
                }}
              />
            ))}
            {hits.map((h) => (
              <Box
                key={h.id}
                sx={{
                  position: 'absolute',
                  top: 3,
                  left: pct(h.at),
                  transform: 'translateX(-50%)',
                  width: 3,
                  height: 8,
                  bgcolor: 'text.primary',
                  borderRadius: 1,
                }}
              />
            ))}
          </Box>
          <Box sx={{ ...line, flexWrap: 'wrap', fontSize: 12, mb: 0.5 }}>
            <Box sx={{ color: 'info.main' }}>
              ▌ {t('teamOpt.frames.actionTime', 'Action')}
            </Box>
            <Box sx={{ color: 'text.primary' }}>
              │ {t('teamOpt.frames.hit', 'Hit')}
            </Box>
            {pauses.length > 0 && (
              <Box sx={{ color: 'warning.main' }}>
                ▌ {t('teamOpt.frames.hitlag', 'Hitlag')}
              </Box>
            )}
          </Box>
          <Box sx={{ maxHeight: 180, overflowY: 'auto' }}>
            {hits.map((h) => (
              <Box
                key={h.id}
                sx={{ ...line, py: 0.25, alignItems: 'baseline' }}
              >
                <Box
                  sx={{
                    minWidth: 48,
                    color: h.at > stop ? 'info.main' : 'text.primary',
                    fontWeight: 650,
                  }}
                >
                  +{h.at} f
                </Box>
                <Box sx={{ flex: 1 }}>
                  {h.label}
                  {h.travel !== undefined && (
                    <>
                      {' '}
                      ·{' '}
                      {t('teamOpt.frames.flight', {
                        defaultValue: 'release +{{at}}, flight {{travel}} f',
                        at: h.at - h.travel,
                        travel: h.travel,
                      })}
                    </>
                  )}
                  {h.snapshot !== undefined && (
                    <>
                      {' '}
                      ·{' '}
                      {t('teamOpt.frames.snapshot', {
                        defaultValue: 'snapshot +{{at}}',
                        at: h.snapshot,
                      })}
                    </>
                  )}
                  {h.at > stop && (
                    <> · {t('teamOpt.frames.later', 'after cancel')}</>
                  )}
                </Box>
              </Box>
            ))}
          </Box>
          {pauses.length > 0 && (
            <Box sx={{ mt: 0.5, color: 'warning.main' }}>
              {t('teamOpt.frames.pauses', {
                defaultValue: 'Hitlag · {{values}}',
                values: pauses
                  .map((h) => `+${h.at} (${h.pause} f)`)
                  .join(' · '),
              })}
            </Box>
          )}
          {pauses.some(
            (h) => h.enemyPause !== undefined && h.enemyPause !== h.pause
          ) && (
            <Box>
              {t('teamOpt.frames.enemyPause', {
                defaultValue: 'Enemy pause · {{values}}',
                values: pauses
                  .map((h) => `+${h.at} (${h.enemyPause ?? h.pause} f)`)
                  .join(' · '),
              })}
            </Box>
          )}
          {pauses.length > 0 && (
            <Box>
              {t(
                'teamOpt.frames.pauseHelp',
                'A hit can freeze the attacker. When a dash has to wait for hitlag to end, that time is already in the cancel. Earlier swings include their own pauses.'
              )}
            </Box>
          )}
        </Box>
      )}
      {delays && (
        <Box>
          {t('teamOpt.frames.followUp', {
            defaultValue:
              'Coordinated attack delay · Xingqiu / Thoma {{x}} f · Yelan / Fischl {{y}} f (gcsim / kqmsim, including stance rules)',
            x: delays[0],
            y: delays[1],
          })}
        </Box>
      )}
      <Box sx={{ pt: 0.5, borderTop: 1, borderColor: 'divider' }}>
        {t('teamOpt.frames.source', 'Kit source')} · {source}
        {profile.basis === 'count' && (
          <> · {t('teamOpt.frames.countedSource', 'Counted frames')}</>
        )}
        {profile.basis === 'estimate' && (
          <>
            {' '}
            · {t('teamOpt.frames.estimatedSource', 'Estimated from game text')}
          </>
        )}
        {profile.basis === 'play' && (
          <> · {t('teamOpt.frames.playSource', 'Measured in play')}</>
        )}
        {edited && <> · {t('teamOpt.frames.modified', 'Includes edits')}</>}
        <Box
          component="details"
          sx={{ mt: 0.5, '& summary': { cursor: 'pointer' } }}
        >
          <summary>
            {t(
              'teamOpt.frames.sourceDetails',
              'How these values are calculated'
            )}
          </summary>
          {t(
            'teamOpt.frames.rawSource',
            'The kit supplies the length, hit timings, pauses and cancel windows. A missing cancel uses full length. Blue marks when you can act again. Hits are scheduled from the press. Conditional hits depend on what happens next. Check the timeline for damage that landed.'
          )}
          {starts?.length ? (
            <Box sx={{ mt: 0.5 }}>
              {t(
                'teamOpt.frames.normalTiming',
                'Each swing starts after the previous normal cancel. The active string and attack speed come from the simulation. W keeps the string, WK and swapping restart it.'
              )}
            </Box>
          ) : null}
          {edited && (
            <Box sx={{ mt: 0.5 }}>
              {t(
                'teamOpt.frames.order',
                'The simulator applies character edits first. A step edit replaces the resulting cancel for this rotation.'
              )}
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  )
}
