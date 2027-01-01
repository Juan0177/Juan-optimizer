import { LeftToRight } from '@genshin-optimizer/common/ui'
import type {
  FrameKind,
  FrameProfile,
  FrameTrace,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { i18n } from '@genshin-optimizer/gi/i18n'
import { alpha, Box, Tooltip, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { caption, FrameDisclosure, line } from './FrameLayout'
import type { HitLabel } from './hitLabel'
import { laneColor } from './laneColors'
import { actionName } from './RotationTiming'
import {
  FieldLabel,
  hairline,
  insetSx,
  numSx,
  rowHoverSx,
  StatTile,
  type,
} from './ui'

export type PlayedStep = SimulationResult['actions'][number]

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

export function FrameFacts({
  member,
  profile,
  frames,
  step,
  edited,
  waitAt,
  walkAt,
  hitLabel,
  children,
}: {
  member: CharacterKey
  profile: FrameProfile
  frames: number
  step?: PlayedStep
  edited?: boolean
  waitAt?: number
  walkAt?: number
  hitLabel?: HitLabel
  children?: ReactNode
}) {
  const { t } = useTranslation('page_team')
  const { trace } = profile
  const {
    next,
    normalStarts: starts,

    windups,
    lastNormal,
  } = trace
  const hits = damageTimes(trace).map((h) => ({
    ...h,
    label: hitLabel?.({ ...h, characterKey: member }) ?? h.label,
  }))
  const pauses = trace.hits
    .filter((h) => h.pause !== undefined)
    .map((h) => (i18n.language === 'en' ? h : { ...h, label: '' }))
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
    (!step || (step.frames === end && !trace.extension)) &&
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
    frames,
    ...hits.map((h) => h.at),
    ...pauses.map((h) => h.at + (h.pause ?? 0))
  )
  const pct = (n: number) => `${(100 * n) / scale}%`
  const title =
    step && next
      ? trace.walk
        ? t('teamOpt.frames.walkCancel', 'Walk')
        : cancelName(t, next)
      : undefined
  const shownHits = hits.length > 0
  const chart = shownHits || pauses.length > 0
  const hitTimes = hits
    .slice(0, 5)
    .map((h) => `+${h.at}`)
    .join(' · ')
  const totalLag = pauses.reduce((n, p) => n + (p.pause ?? 0), 0)
  const stats = [
    step && [t('teamOpt.frames.length', 'Full length'), frames],
    step && title && !chart && [title, stop],
    totalLag > 0 && [t('teamOpt.frames.hitlag', 'Hitlag'), totalLag],
    windups[0] && [
      t('teamOpt.frames.windupLabel', 'Windup'),
      windups[0].frames,
    ],
    hits[0]?.travel !== undefined && [
      t('teamOpt.frames.flightLabel', 'Projectile travel'),
      hits[0].travel,
    ],
    step &&
      frames !== trace.frames && [
        t('teamOpt.frames.kitLengthLabel', 'Kit length'),
        trace.frames,
      ],
    step &&
      cancel !== end && [
        t('teamOpt.frames.beforeEdit', 'Before step edit'),
        end,
      ],
  ].filter((x): x is [string, number] => Array.isArray(x))
  const ticks = Array.from(
    new Set([
      0,
      Math.round(scale / 4),
      Math.round(scale / 2),
      Math.round((scale * 3) / 4),
      scale,
    ])
  )
  return (
    <Box sx={{ display: 'grid', gap: 1.5, minWidth: 0, ...caption }}>
      {step && stats.length > 0 && (
        <Box sx={{ ...line, flexWrap: 'wrap', gap: 2, columnGap: 3 }}>
          {stats.map(([label, n]) => (
            <StatTile key={label} label={label} value={`${n} f`} />
          ))}
        </Box>
      )}
      {chart && (
        <Box sx={{ ...insetSx, px: { xs: 1.5, md: 2 }, py: 1.5 }}>
          <Box
            sx={{
              ...line,
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              mb: 1.25,
            }}
          >
            <Typography sx={{ ...type.title, color: 'text.primary' }}>
              {title && step
                ? t('teamOpt.frames.transition', {
                    defaultValue: '{{action}} → {{next}} at {{time}} f',
                    action: step.text,
                    next: title,
                    time: stop,
                  })
                : t('teamOpt.frames.fromPress', 'Frames from the press')}
            </Typography>
            <Box sx={{ ...line, gap: 1.25 }}>
              <Box sx={{ ...line, gap: 0.65 }}>
                <Box sx={{ width: 3, height: 10, bgcolor: 'text.primary' }} />
                {t('teamOpt.frames.hit', 'Hit')}
              </Box>
              {totalLag > 0 && (
                <Box sx={{ ...line, gap: 0.65 }}>
                  <Box
                    sx={{
                      width: 9,
                      height: 9,
                      bgcolor: 'warning.main',
                      borderRadius: 0.5,
                    }}
                  />
                  {t('teamOpt.frames.hitlag', 'Hitlag')}
                </Box>
              )}
            </Box>
          </Box>
          <LeftToRight>
            <Box sx={{ position: 'relative', height: 60, mx: 0.5, mb: 0.5 }}>
              {ticks.map((n) => (
                <Box
                  key={n}
                  sx={{
                    position: 'absolute',
                    left: pct(n),
                    top: 0,
                    bottom: 18,
                    borderLeft: 1,
                    borderColor: 'divider',
                  }}
                >
                  <Box
                    sx={{
                      position: 'absolute',
                      top: 42,
                      transform:
                        n === 0
                          ? 'none'
                          : n === scale
                            ? 'translateX(-100%)'
                            : 'translateX(-50%)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {n}
                    {n === scale ? ' f' : ''}
                  </Box>
                </Box>
              ))}
              <Box
                sx={{
                  position: 'absolute',
                  insetInline: 0,
                  top: 6,
                  height: 30,
                  borderRadius: 1,
                  bgcolor: 'action.selected',
                }}
              >
                <Box
                  sx={(theme) => ({
                    position: 'absolute',
                    insetBlock: 0,
                    width: pct(stop),
                    borderRadius: 1,
                    bgcolor: alpha(laneColor(theme, member), 0.38),
                  })}
                />
                {pauses
                  .filter((h) => h.pause)
                  .map((h) => (
                    <Tooltip key={h.id} title={`+${h.at} · ${h.pause} f`}>
                      <Box
                        sx={{
                          position: 'absolute',
                          top: 0,
                          left: pct(h.at),
                          width: pct(h.pause ?? 0),
                          minWidth: '1px',
                          height: '100%',
                          bgcolor: 'warning.main',
                        }}
                      />
                    </Tooltip>
                  ))}
                {hits.map((h) => (
                  <Tooltip key={h.id} title={`${h.label} · +${h.at} f`}>
                    <Box
                      sx={{
                        position: 'absolute',
                        top: 3,
                        left: pct(h.at),
                        transform: 'translateX(-50%)',
                        width: 3,
                        height: 24,
                        bgcolor: 'text.primary',
                        borderRadius: 0.5,
                      }}
                    />
                  </Tooltip>
                ))}
                {stop < scale && (
                  <Box
                    sx={{
                      position: 'absolute',
                      left: pct(stop),
                      insetBlock: -3,
                      width: 2,
                      transform: 'translateX(-50%)',
                      bgcolor: 'text.primary',
                      '&::before': {
                        content: '""',
                        position: 'absolute',
                        top: -1,
                        left: -2,
                        width: 6,
                        height: 6,
                        bgcolor: 'inherit',
                        transform: 'rotate(45deg)',
                      },
                    }}
                  />
                )}
              </Box>
            </Box>
          </LeftToRight>
          {formula ? (
            <Box
              sx={{
                ...numSx,
                color: 'text.primary',
                fontSize: 14,
                fontWeight: 600,
                mt: 1.5,
              }}
            >
              {[...segments, base].join(' + ')}
              {pause > 0 && (
                <>
                  {' '}
                  +{' '}
                  <Box component="span" sx={{ color: 'warning.main' }}>
                    {t('teamOpt.frames.lagTotal', {
                      defaultValue: '{{lag}} f hitlag',
                      lag: pause,
                    })}
                  </Box>
                </>
              )}{' '}
              = {total} f
            </Box>
          ) : null}
          {(shownHits || windups[0]) && (
            <Box sx={{ ...line, flexWrap: 'wrap', mt: 1.5 }}>
              {!step && windups[0] && (
                <Box sx={{ mr: 1 }}>
                  {t('teamOpt.frames.windupLabel', 'Windup')}{' '}
                  {windups[0].frames} f
                </Box>
              )}
              {shownHits && (
                <Box sx={{ color: 'text.primary' }}>
                  {hits.length > 5
                    ? t('teamOpt.frames.hitRange', {
                        defaultValue: '{{n}} hits · +{{first}} to +{{last}} f',
                        n: hits.length,
                        first: hits[0].at,
                        last: hits[hits.length - 1].at,
                      })
                    : t('teamOpt.frames.hitsAt', {
                        defaultValue: 'Hits at {{times}} f',
                        times: hitTimes,
                      })}
                </Box>
              )}
            </Box>
          )}
        </Box>
      )}
      {children}
      <FrameDisclosure
        title={t('teamOpt.frames.sourceDetails', 'Timing details')}
        info={t(
          'teamOpt.frames.rawSource',
          'Frames count from the press. The bar ends when the next action can start. Check the timeline for hits that landed.'
        )}
      >
        <TimingDetails
          profile={profile}
          hits={hits}
          pauses={pauses}
          stop={stop}
          waitAt={waitAt}
          walkAt={walkAt}
          edited={edited}
        />
      </FrameDisclosure>
    </Box>
  )
}

type Hit = FrameTrace['hits'][number]

function HitTable({
  hits,
  pauses,
  stop,
}: {
  hits: Hit[]
  pauses: Hit[]
  stop: number
}) {
  const { t } = useTranslation('page_team')
  const flight = hits.some((h) => h.travel !== undefined)
  const snapshot = hits.some((h) => h.snapshot !== undefined)
  const enemy = pauses.some(
    (h) => h.enemyPause !== undefined && h.enemyPause !== h.pause
  )
  const byTime = new Map(pauses.map((p) => [p.at, p]))
  const rows = [
    ...hits,
    ...pauses.filter((p) => !hits.some((h) => p.at === h.at)),
  ].sort((a, b) => a.at - b.at)
  if (!rows.length) return null
  return (
    <Box sx={{ ...insetSx, maxHeight: 224, overflow: 'auto' }}>
      <Box
        component="table"
        aria-label={t('teamOpt.frames.hits', 'Hits')}
        sx={{
          width: '100%',
          ...numSx,
          borderSpacing: 0,
          fontSize: 12.5,
          textAlign: 'right',
          '& th, & td': { px: { xs: 0.75, sm: 1.5 }, py: 0.625 },
          '& th': {
            ...type.label,
            position: 'sticky',
            top: 0,
            bgcolor: 'background.paper',
          },
          '& td': {
            color: 'text.primary',
            borderTop: hairline,
            whiteSpace: 'nowrap',
          },
          '& tr > :first-of-type': {
            textAlign: 'left',
            whiteSpace: 'normal',
            overflowWrap: 'anywhere',
          },
          '& tbody tr': rowHoverSx,
        }}
      >
        <thead>
          <tr>
            <th scope="col">{t('teamOpt.frames.hit', 'Hit')}</th>
            {snapshot && (
              <th scope="col">{t('teamOpt.frames.snapshot', 'Snapshot')}</th>
            )}
            {flight && (
              <th scope="col">{t('teamOpt.frames.release', 'Release')}</th>
            )}
            {flight && (
              <th scope="col">{t('teamOpt.frames.flight', 'Flight')}</th>
            )}
            <th scope="col">{t('teamOpt.frames.impact', 'Impact')}</th>
            {!!pauses.length && (
              <th scope="col">{t('teamOpt.frames.hitlag', 'Hitlag')}</th>
            )}
            {enemy && (
              <th scope="col">
                {t('teamOpt.frames.enemyPause', 'Enemy pause')}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((h) => {
            const pause = h.pause === undefined ? byTime.get(h.at) : h
            return (
              <tr key={h.id}>
                <td>{h.label || t('teamOpt.frames.hitlag', 'Hitlag')}</td>
                {snapshot && (
                  <td>{h.snapshot !== undefined ? `+${h.snapshot}` : '—'}</td>
                )}
                {flight && (
                  <td>
                    {h.travel !== undefined ? `+${h.at - h.travel}` : '—'}
                  </td>
                )}
                {flight && (
                  <td>{h.travel !== undefined ? `${h.travel} f` : '—'}</td>
                )}
                <td>
                  <Box component="span" sx={{ fontWeight: 650 }}>
                    +{h.at} f
                  </Box>
                  {h.at > stop && (
                    <Box sx={type.label}>
                      {t('teamOpt.frames.later', 'after cancel')}
                    </Box>
                  )}
                </td>
                {!!pauses.length && <td>{pause ? `${pause.pause} f` : '—'}</td>}
                {enemy && (
                  <td>
                    {pause ? `${pause.enemyPause ?? pause.pause} f` : '—'}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </Box>
    </Box>
  )
}

function TimingDetails({
  profile,
  hits,
  pauses,
  stop,
  waitAt,
  walkAt,
  edited,
}: {
  profile: FrameProfile
  hits: Hit[]
  pauses: Hit[]
  stop: number
  waitAt?: number
  walkAt?: number
  edited?: boolean
}) {
  const { t } = useTranslation('page_team')
  const { trace, source, basis, setup, action } = profile
  const { normalStarts, delays, cooldown, windups, droplets } = trace
  const speed = [...new Set(trace.speed.map((n) => Math.round(n * 100)))]
  const fact = (label: string, value: ReactNode, tip?: string) => (
    <Box
      sx={{
        ...line,
        alignItems: 'baseline',
        justifyContent: 'space-between',
        py: 0.5,
      }}
    >
      <FieldLabel tip={tip}>{label}</FieldLabel>
      <Box
        sx={{
          ...numSx,
          textAlign: 'right',
          color: 'text.primary',
          fontWeight: 600,
        }}
      >
        {value}
      </Box>
    </Box>
  )
  return (
    <Box
      sx={{
        ...caption,
        display: 'grid',
        gridTemplateColumns: 'minmax(0,1fr)',
        gap: 1,
      }}
    >
      <HitTable hits={hits} pauses={pauses} stop={stop} />
      <Box>
        {setup && fact(t('teamOpt.frames.setup', 'Setup'), setup)}
        {!!normalStarts?.length &&
          fact(
            t('teamOpt.frames.swings', 'Swing starts'),
            <Box
              sx={{
                ...line,
                justifyContent: 'flex-end',
                flexWrap: 'wrap',
                gap: 1.25,
              }}
            >
              {normalStarts.map((n) => (
                <Box
                  component="span"
                  key={`${n.offset}-${n.index}`}
                  sx={{ whiteSpace: 'nowrap' }}
                >
                  <Box component="span" sx={type.label}>
                    N{n.index + 1}
                  </Box>{' '}
                  +{n.offset}
                </Box>
              ))}
            </Box>,
            t(
              'teamOpt.frames.normalTiming',
              'Each swing starts at the previous normal cancel. W continues the string. Walking or swapping restarts it.'
            )
          )}
        {!!trace.stringLength &&
          !!normalStarts?.length &&
          (normalStarts[0].index > 0 ||
            normalStarts.some((n, i) => i > 0 && !n.index)) &&
          fact(
            t('teamOpt.frames.continuation', 'String reset'),
            `N${trace.stringLength} → N1`
          )}
        {windups.map((w) => (
          <Box key={`${w.at}-${w.frames}`}>
            {fact(
              t('teamOpt.frames.windupLabel', 'Windup'),
              `${w.frames} f · +${w.at}`,
              t(
                'teamOpt.frames.windupHelp',
                'Length and start. A negative windup starts the move early.'
              )
            )}
          </Box>
        ))}
        {droplets && (
          <>
            {fact(t('teamOpt.frames.droplets', 'Droplets'), droplets.count)}
            {fact(
              t('teamOpt.frames.channel', 'Collect / charge / channel'),
              `3 / ${droplets.evaluation} / ${droplets.channel} f`
            )}
          </>
        )}
        {speed.some(Boolean) &&
          fact(
            t('teamOpt.frames.speed', 'Attack speed bonus'),
            `${speed.join('% → ')}%`
          )}
        {trace.manChai !== undefined &&
          fact(
            t('teamOpt.frames.manChai', 'Man Chai return'),
            `+${action.kind === 'burst' ? 61 : 33} + ${trace.manChai} f`,
            t(
              'teamOpt.frames.manChaiHelp',
              'Set [man_chai_delay=40] on Q or a Skill plunge. The plunge needs Wushou Stance and more than 50% HP.'
            )
          )}
        {cooldown &&
          fact(
            t('teamOpt.frames.cooldown', 'Base cooldown'),
            `${cooldown.frames} f · +${cooldown.delay ?? 0}`,
            t(
              'teamOpt.frames.cooldownHelp',
              'Length and start before resets or reductions.'
            )
          )}
        {trace.dynamic &&
          fact(
            t('teamOpt.frames.dynamic', 'Channel length'),
            t('teamOpt.frames.resource', 'Varies with resources')
          )}
        {waitAt !== undefined && walkAt !== undefined
          ? fact(
              t('teamOpt.frames.walkQueue', 'Wait / walk'),
              `W +${waitAt} · WK +${walkAt} f`
            )
          : trace.walkFrames !== undefined &&
            fact(
              t('teamOpt.frames.walkCancel', 'Walk'),
              `+${trace.walkFrames} f`
            )}
        {!!trace.extension &&
          fact(
            t('teamOpt.frames.extension', 'Additional hitlag'),
            `+${trace.extension} f`
          )}
        {delays && (
          <Box sx={{ mt: 1, borderTop: hairline, pt: 1 }}>
            <FieldLabel
              tip={t(
                'teamOpt.frames.delayHelp',
                'Delays for coordinated attacks use the active stance and gcsim or kqmsim data.'
              )}
            >
              {t('teamOpt.frames.followUp', 'Coordinated attack delay')}
            </FieldLabel>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns:
                  'repeat(auto-fit,minmax(min(156px,100%),1fr))',
                columnGap: 3,
              }}
            >
              {fact(
                t('teamOpt.frames.xingqiuThoma', 'Xingqiu / Thoma'),
                `${delays[0]} f`
              )}
              {fact(
                t('teamOpt.frames.yelanFischl', 'Yelan / Fischl'),
                `${delays[1]} f`
              )}
            </Box>
          </Box>
        )}
      </Box>
      <Box sx={{ borderTop: hairline, pt: 0.5 }}>
        {fact(
          t('teamOpt.frames.source', 'Kit source'),
          [
            source,
            basis === 'count' &&
              t('teamOpt.frames.countedSource', 'Counted frames'),
            basis === 'estimate' &&
              t('teamOpt.frames.estimatedSource', 'Estimated from game text'),
            basis === 'play' &&
              t('teamOpt.frames.playSource', 'Measured in play'),
            edited && t('teamOpt.frames.modified', 'Includes edits'),
          ]
            .filter(Boolean)
            .join(' · ')
        )}
      </Box>
    </Box>
  )
}
