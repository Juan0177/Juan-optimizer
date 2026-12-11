import BoltIcon from '@mui/icons-material/Bolt'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import CloseIcon from '@mui/icons-material/Close'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import {
  alpha,
  Box,
  Button,
  Collapse,
  Dialog,
  DialogContent,
  IconButton,
  Slider,
  Typography,
} from '@mui/material'
import type { Theme } from '@mui/material/styles'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { pressSx } from './motion'
import { focusSx, hairline, insetSx, numSx, quickSx, tokens, type } from './ui'

const dismissedKey = 'notice_timed_er'
const readDismissed = () => {
  try {
    return localStorage.getItem(dismissedKey) === 'seen'
  } catch {
    return false
  }
}

/**
 * Above the tab: the ER calculator's default is now Timed rotation, with how it works
 * (`TimedErExplainer`); dismissed once on this device, it folds away and stays away
 */
export function TimedErNotice() {
  const { t } = useTranslation('page_team')
  const [dismissed, setDismissed] = useState(readDismissed)
  const [shown, setShown] = useState(!dismissed)
  const [open, setOpen] = useState(false)
  const dismiss = () => {
    try {
      localStorage.setItem(dismissedKey, 'seen')
    } catch {
      // (kept for this visit only)
    }
    setShown(false)
  }
  if (dismissed) return null
  return (
    <>
      <Collapse in={shown} onExited={() => setDismissed(true)}>
        <Box
          role="status"
          sx={(theme) => ({
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 1.75,
            rowGap: 1.25,
            pl: 2.25,
            pr: 1.25,
            py: { xs: 1, sm: 1.5 },
            overflow: 'hidden',
            borderRadius: tokens.radius.panel,
            border: `1px solid ${alpha(theme.palette.warning.main, 0.45)}`,
            bgcolor: alpha(theme.palette.warning.main, 0.08),
            // (its accent along the left edge)
            '&::before': {
              content: '""',
              position: 'absolute',
              left: 0,
              top: 0,
              bottom: 0,
              width: 4,
              bgcolor: 'warning.main',
            },
          })}
        >
          <Box
            aria-hidden
            sx={(theme) => ({
              // (phones: the title and its buttons only, the explainer says the rest)
              display: { xs: 'none', sm: 'grid' },
              placeItems: 'center',
              width: 38,
              height: 38,
              flexShrink: 0,
              borderRadius: '50%',
              color: 'warning.main',
              bgcolor: alpha(theme.palette.warning.main, 0.16),
              '& svg': { fontSize: 22 },
            })}
          >
            <BoltIcon />
          </Box>
          <Box sx={{ flex: '1 1 240px', minWidth: 0 }}>
            <Typography
              sx={{ fontSize: { xs: 14, sm: 15.5 }, fontWeight: 700 }}
            >
              {t(
                'teamOpt.timedEr.title',
                'The Energy calculation default has changed'
              )}
            </Typography>
            <Typography
              sx={{
                fontSize: 13,
                color: 'text.secondary',
                display: { xs: 'none', sm: 'block' },
              }}
            >
              {t(
                'teamOpt.timedEr.line',
                'ER is now worked out with Timed rotation: more reliable.'
              )}
            </Typography>
          </Box>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              ml: 'auto',
            }}
          >
            <Button
              variant="contained"
              color="warning"
              onClick={() => setOpen(true)}
              sx={{
                textTransform: 'none',
                fontWeight: 650,
                whiteSpace: 'nowrap',
                ...pressSx,
              }}
            >
              {t('teamOpt.timedEr.see', 'See how it works')}
            </Button>
            <IconButton
              aria-label={t('teamOpt.timedEr.dismiss', 'Dismiss')}
              onClick={dismiss}
              sx={{ color: 'text.secondary', ...focusSx }}
            >
              <CloseIcon sx={{ fontSize: 20 }} />
            </IconButton>
          </Box>
        </Box>
      </Collapse>
      <TimedErExplainer
        open={open}
        onClose={() => setOpen(false)}
        onDone={() => {
          setOpen(false)
          dismiss()
        }}
      />
    </>
  )
}

/* ---------- the example ---------- */

/**
 * The explainer's example: one member, its Burst's cost, a 20 s rotation with its Bursts at 0 s
 * and 12 s (the next rotation's at 20 s), a particle every 2 s giving 12 Energy at 100% ER
 */
const EXAMPLE = {
  length: 20,
  cost: 60,
  bursts: [0, 12],
  particles: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19],
  gain: 12,
}
/** The ER the timed way needs: the fewest particles before a Burst must pay for it */
const TIMED_NEED = Math.ceil(
  (EXAMPLE.cost /
    (Math.min(
      ...EXAMPLE.bursts.map((at, i) => {
        const next = EXAMPLE.bursts[i + 1] ?? EXAMPLE.length + EXAMPLE.bursts[0]
        return EXAMPLE.particles.filter((t) => t > at && t < next).length
      })
    ) *
      EXAMPLE.gain)) *
    100
)

/**
 * The example at an ER (×100%): the average's total against what its Bursts need, and the timed
 * gauge from empty after the first Burst: each particle as it lands (a full gauge keeps none of
 * it), the Energy at the second Burst and at the next rotation's first
 */
function playExample(er: number) {
  const gain = EXAMPLE.gain * er
  const total = EXAMPLE.particles.length * gain
  const needed = EXAMPLE.bursts.length * EXAMPLE.cost
  let energy = 0
  const points = [{ t: 0, energy: 0 }]
  const arrivals: { t: number; kept: number; after: number }[] = []
  const casts: { t: number; energy: number }[] = []
  const castsAt = [...EXAMPLE.bursts.slice(1), EXAMPLE.length]
  for (const t of EXAMPLE.particles) {
    while (castsAt.length && castsAt[0] < t) {
      const at = castsAt.shift()!
      casts.push({ t: at, energy })
      points.push({ t: at, energy })
      if (energy >= EXAMPLE.cost - 1e-9) energy = 0
      points.push({ t: at, energy })
    }
    const kept = Math.min(gain, EXAMPLE.cost - energy)
    energy += kept
    arrivals.push({ t, kept, after: energy })
    points.push({ t, energy })
  }
  for (const at of castsAt) {
    casts.push({ t: at, energy })
    points.push({ t: at, energy })
  }
  return { gain, total, needed, points, arrivals, casts }
}

/* ---------- the explainer ---------- */

/** The example's sketches: a rotation 20 s wide, its time axis, x in the sketch's own units */
const X0 = 40
const XW = 480
const xOf = (t: number) => X0 + (t / EXAMPLE.length) * XW
const ELEMENT = (theme: Theme) =>
  (theme.palette as unknown as Record<string, { main: string }>)['electro']
    ?.main ?? theme.palette.text.primary

/**
 * How the ER calculator works, on one example rotation: the old way (the rotation's Energy added
 * up) and the new one (the gauge followed as it plays), with an ER to try; why the new one is more
 * reliable, and how to switch back
 */
export function TimedErExplainer({
  open,
  onClose,
  onDone,
}: {
  open: boolean
  onClose: () => void
  /** "Got it" (absent: it closes) */
  onDone?: () => void
}) {
  const { t } = useTranslation('page_team')
  const [er, setEr] = useState(100)
  const play = playExample(er / 100)
  const averageOk = play.total >= play.needed - 1e-9
  const last = play.casts.at(-1)!
  const timedOk = last.energy >= EXAMPLE.cost - 1e-9
  const short = Math.ceil(EXAMPLE.cost - last.energy - 1e-9)
  const lost = play.arrivals.reduce((n, a) => n + (play.gain - a.kept), 0)
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: tokens.radius.panel,
          bgcolor: tokens.panel,
          backgroundImage: 'none',
          border: hairline,
        },
      }}
    >
      <DialogContent sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Box
          sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, mb: 1.75 }}
        >
          <Box sx={{ flex: 1 }}>
            <Typography sx={{ ...type.title, fontSize: 17 }}>
              {t('teamOpt.timedEr.dialogTitle', 'How Energy is calculated')}
            </Typography>
            <Typography sx={type.label}>
              {t(
                'teamOpt.timedEr.dialogLine',
                'One example rotation, the old way and the new way.'
              )}
            </Typography>
          </Box>
          <IconButton
            size="small"
            aria-label={t('teamOpt.timedEr.close', 'Close')}
            onClick={onClose}
            sx={{ color: 'text.secondary', ...focusSx }}
          >
            <CloseIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Box>

        {/* 1. the example rotation */}
        <Box sx={{ ...insetSx, p: { xs: 1.25, sm: 1.5 } }}>
          <StepHead
            n={1}
            title={t('teamOpt.timedEr.exampleTitle', 'The example rotation')}
            line={t('teamOpt.timedEr.exampleLine', {
              defaultValue:
                'A 20 s rotation. One member Bursts at 0 s and 12 s, each Burst costs {{cost}} Energy. A particle lands every 2 s.',
              cost: EXAMPLE.cost,
            })}
          />
          <RotationStrip gain={play.gain} />
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              columnGap: 2,
              rowGap: 0.5,
              mt: 0.75,
              fontSize: 12,
              color: 'text.secondary',
            }}
          >
            <Legend mark="burst">
              {t('teamOpt.timedEr.legendBurst', {
                defaultValue: 'Burst ({{cost}} Energy)',
                cost: EXAMPLE.cost,
              })}
            </Legend>
            <Legend mark="orb">
              {t('teamOpt.timedEr.legendOrb', {
                defaultValue: 'Particles: +{{gain}} Energy each',
                gain: Math.round(play.gain * 10) / 10,
              })}
            </Legend>
          </Box>
        </Box>

        {/* 2. the ER to try */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            mt: 1.5,
            px: 0.5,
          }}
        >
          <Typography sx={{ fontSize: 13, fontWeight: 650, flexShrink: 0 }}>
            {t('teamOpt.timedEr.tryEr', 'Try an ER')}
          </Typography>
          <Slider
            size="small"
            min={100}
            max={150}
            step={5}
            value={er}
            onChange={(_, value) => setEr(value as number)}
            marks={[
              {
                value: TIMED_NEED,
                label: t('teamOpt.timedEr.markNeed', {
                  defaultValue: '{{need}}%: enough',
                  need: TIMED_NEED,
                }),
              },
            ]}
            aria-label={t('teamOpt.timedEr.tryEr', 'Try an ER')}
            sx={{ flex: 1, maxWidth: 420, color: 'text.primary' }}
          />
          <Typography
            sx={{ fontSize: 15, fontWeight: 700, minWidth: 52, ...numSx }}
          >
            {er}%
          </Typography>
        </Box>

        {/* 3. both ways, on it */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '1fr 1.35fr' },
            gap: 1.5,
            mt: 1.25,
          }}
        >
          <MethodCard
            n={2}
            name={t('teamOpt.kqm.calc.methodAverage', 'Rotation average')}
            tag={t('teamOpt.timedEr.old', 'Old')}
            verdict={
              averageOk
                ? t('teamOpt.timedEr.looksEnough', 'Looks enough')
                : t('teamOpt.timedEr.notEnough', 'Not enough')
            }
            ok={averageOk}
            line={t('teamOpt.timedEr.averageHow', {
              defaultValue:
                'Adds up the whole rotation: {{count}} particles × {{gain}} = {{total}} Energy, for 2 Bursts that need {{needed}}.',
              count: EXAMPLE.particles.length,
              gain: Math.round(play.gain * 10) / 10,
              total: Math.round(play.total),
              needed: play.needed,
            })}
          >
            <AverageBar total={play.total} needed={play.needed} />
          </MethodCard>
          <MethodCard
            n={3}
            name={t('teamOpt.kqm.calc.methodTimed', 'Timed rotation')}
            tag={t('teamOpt.timedEr.new', 'New · more reliable')}
            good
            verdict={
              timedOk
                ? t('teamOpt.timedEr.enough', 'Enough')
                : t('teamOpt.timedEr.short', {
                    defaultValue: '{{short}} short',
                    short,
                  })
            }
            ok={timedOk}
            line={
              timedOk
                ? t('teamOpt.timedEr.timedOk', {
                    defaultValue:
                      'Follows the gauge: each Burst has its {{cost}} when it’s cast.',
                    cost: EXAMPLE.cost,
                  })
                : t('teamOpt.timedEr.timedHow', {
                    defaultValue:
                      'Follows the gauge: it’s full before 12 s, so {{lost}} Energy is lost. Only {{energy}} arrives before the next Burst, which needs {{cost}}.',
                    lost: Math.round(lost),
                    energy: Math.floor(last.energy + 1e-9),
                    cost: EXAMPLE.cost,
                  })
            }
          >
            <Box sx={{ width: '100%' }}>
              <GaugeSketch play={play} />
              <BurstTiles
                tiles={EXAMPLE.bursts.map((at, i) => {
                  const until = EXAMPLE.bursts[i + 1] ?? EXAMPLE.length
                  return {
                    at,
                    energy: play.casts[i]?.energy ?? 0,
                    dots: play.arrivals
                      .filter((a) => a.t > at && a.t < until)
                      .map((a) => ({
                        id: `${a.t}`,
                        lost: a.kept < play.gain - 1e-9,
                      })),
                  }
                })}
              />
            </Box>
          </MethodCard>
        </Box>

        {/* the outcome, in a line */}
        <Box
          sx={(theme) => ({
            mt: 1.25,
            px: 1.5,
            py: 1,
            borderRadius: tokens.radius.inset,
            fontSize: 13,
            bgcolor: alpha(theme.palette.text.primary, 0.05),
          })}
        >
          {er < TIMED_NEED
            ? t('teamOpt.timedEr.outcomeShort', {
                defaultValue:
                  'At {{er}}% ER the old way says it’s enough, but the second Burst can’t be cast in time. The new way asks for {{need}}% ER.',
                er,
                need: TIMED_NEED,
              })
            : t('teamOpt.timedEr.outcomeOk', {
                defaultValue:
                  'At {{er}}% ER every Burst has its Energy in time: both ways agree.',
                er,
              })}
        </Box>

        {/* the way back */}
        <Box
          sx={{
            ...insetSx,
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            columnGap: 1.5,
            rowGap: 1,
            mt: 1.5,
            px: 1.5,
            py: 1.25,
          }}
        >
          <Typography sx={{ fontSize: 13, fontWeight: 650 }}>
            {t('teamOpt.timedEr.backTitle', 'Switch back')}
          </Typography>
          <Typography sx={type.label}>
            {t(
              'teamOpt.timedEr.backLine',
              'ER calculator › Calculation method'
            )}
          </Typography>
          <SegmentedSketch
            left={t('teamOpt.kqm.calc.methodAverage', 'Rotation average')}
            right={t('teamOpt.kqm.calc.methodTimed', 'Timed rotation')}
          />
          <Typography sx={{ ...type.label, ml: { sm: 'auto' } }}>
            {t('teamOpt.timedEr.backNote', 'Each team keeps its own choice.')}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
          <Button
            variant="contained"
            color="inherit"
            onClick={onDone ?? onClose}
            sx={{ textTransform: 'none', fontWeight: 650, ...pressSx }}
          >
            {t('teamOpt.timedEr.done', 'Got it')}
          </Button>
        </Box>
      </DialogContent>
    </Dialog>
  )
}

/** A part's heading: its number, its title, a short line */
function StepHead({
  n,
  title,
  line,
  aside,
}: {
  n: number
  title: string
  line?: string
  aside?: ReactNode
}) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, mb: 1 }}>
      <Box
        aria-hidden
        sx={(theme) => ({
          display: 'grid',
          placeItems: 'center',
          width: 20,
          height: 20,
          mt: 0.125,
          flexShrink: 0,
          borderRadius: '50%',
          fontSize: 11.5,
          fontWeight: 700,
          ...numSx,
          border: `1.5px solid ${alpha(theme.palette.text.primary, 0.4)}`,
        })}
      >
        {n}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography sx={{ fontSize: 14, fontWeight: 650, flex: 1 }}>
            {title}
          </Typography>
          {aside}
        </Box>
        {line && (
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
            {line}
          </Typography>
        )}
      </Box>
    </Box>
  )
}

function Legend({
  mark,
  children,
}: {
  mark: 'burst' | 'orb'
  children: ReactNode
}) {
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
      <Box
        aria-hidden
        sx={(theme) =>
          mark === 'burst'
            ? {
                width: 10,
                height: 10,
                borderRadius: 0.5,
                transform: 'rotate(45deg)',
                bgcolor: 'text.primary',
              }
            : {
                width: 9,
                height: 9,
                borderRadius: '50%',
                bgcolor: ELEMENT(theme),
              }
        }
      />
      {children}
    </Box>
  )
}

/** The way: its name and tag, its verdict, the sketch, then how it counts */
function MethodCard({
  n,
  name,
  tag,
  good,
  verdict,
  ok,
  line,
  children,
}: {
  n: number
  name: string
  tag: string
  good?: boolean
  verdict: string
  ok: boolean
  line: string
  children: ReactNode
}) {
  return (
    <Box
      sx={(theme) => ({
        ...insetSx,
        p: { xs: 1.25, sm: 1.5 },
        display: 'flex',
        flexDirection: 'column',
        ...(good && { borderColor: alpha(theme.palette.success.main, 0.45) }),
      })}
    >
      <StepHead
        n={n}
        title={name}
        aside={
          <Box
            component="span"
            sx={(theme) => ({
              px: 0.875,
              py: 0.125,
              borderRadius: 999,
              fontSize: 11.5,
              fontWeight: 650,
              whiteSpace: 'nowrap',
              color: good ? 'success.main' : 'text.secondary',
              bgcolor: good
                ? alpha(theme.palette.success.main, 0.12)
                : alpha(theme.palette.text.primary, 0.06),
            })}
          >
            {tag}
          </Box>
        }
      />
      <Box sx={{ flex: 1, display: 'flex', alignItems: 'center' }}>
        {children}
      </Box>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 1,
          mt: 1,
        }}
      >
        <Box
          sx={(theme) => ({
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.375,
            px: 0.875,
            py: 0.25,
            flexShrink: 0,
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 700,
            ...numSx,
            color: ok ? 'success.main' : 'error.main',
            bgcolor: alpha(
              ok ? theme.palette.success.main : theme.palette.error.main,
              0.12
            ),
            '& svg': { fontSize: 14 },
          })}
        >
          {ok ? <CheckRoundedIcon /> : <CloseRoundedIcon />}
          {verdict}
        </Box>
        <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
          {line}
        </Typography>
      </Box>
    </Box>
  )
}

const sketchSx = (theme: Theme) => ({
  display: 'block',
  width: '100%',
  height: 'auto',
  color: theme.palette.text.primary,
  '& .orb': { fill: ELEMENT(theme) },
  '& .orbLost': { fill: 'none', stroke: ELEMENT(theme), strokeOpacity: 0.7 },
  '& .gauge': { stroke: ELEMENT(theme) },
  '& .fill': { fill: alpha(ELEMENT(theme), 0.16) },
  '& .q': { fill: theme.palette.background.default },
  '& .bad': { fill: theme.palette.error.main },
  '& .good': { fill: theme.palette.success.main },
  '& .missing': {
    fill: alpha(theme.palette.error.main, 0.28),
    stroke: theme.palette.error.main,
    strokeWidth: 1.5,
    strokeDasharray: '3 2',
  },
  '& .spill': {
    fill: alpha(ELEMENT(theme), 0.22),
    stroke: alpha(ELEMENT(theme), 0.8),
    strokeWidth: 1.5,
    strokeDasharray: '3 2',
  },
  '& .muted': { fill: theme.palette.text.secondary },
  // (a phone: the figures the legend already gives left out, so the rest stays readable)
  [theme.breakpoints.down('sm')]: { '& .xsHide': { display: 'none' } },
})

/** A Burst on the sketch's time axis: a diamond with Q (`next`: the next rotation's, outlined) */
function BurstMark({ x, y, next }: { x: number; y: number; next?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect
        x="-8"
        y="-8"
        width="16"
        height="16"
        rx="3"
        transform="rotate(45)"
        fill={next ? 'none' : 'currentColor'}
        stroke="currentColor"
        strokeWidth={next ? 1.5 : 0}
        strokeDasharray={next ? '3 2' : undefined}
      />
      <text
        y="5"
        fontSize="13"
        fontWeight="700"
        textAnchor="middle"
        className={next ? undefined : 'q'}
        fill={next ? 'currentColor' : undefined}
      >
        Q
      </text>
    </g>
  )
}

/** The example rotation on its time axis: its Bursts and when each particle lands */
function RotationStrip({ gain }: { gain: number }) {
  const y = 44
  return (
    <Box
      component="svg"
      viewBox="0 0 560 74"
      sx={(theme) => ({ ...sketchSx(theme), maxWidth: 640, mx: 'auto' })}
    >
      {[0, 4, 8, 12, 16, 20].map((s) => (
        <g key={s}>
          <line
            x1={xOf(s)}
            x2={xOf(s)}
            y1={y - 14}
            y2={y + 14}
            stroke="currentColor"
            strokeOpacity="0.12"
          />
          <text
            x={xOf(s)}
            y="15"
            fontSize="16"
            textAnchor="middle"
            className="muted"
          >
            {s}s
          </text>
        </g>
      ))}
      <line
        x1={xOf(0)}
        x2={xOf(EXAMPLE.length)}
        y1={y}
        y2={y}
        stroke="currentColor"
        strokeOpacity="0.3"
        strokeWidth="1.5"
      />
      {EXAMPLE.particles.map((t) => (
        <g key={t}>
          <circle cx={xOf(t)} cy={y} r="6" className="orb" />
          <text
            x={xOf(t)}
            y={y + 26}
            fontSize="12.5"
            textAnchor="middle"
            className="muted xsHide"
          >
            +{Math.round(gain * 10) / 10}
          </text>
        </g>
      ))}
      {EXAMPLE.bursts.map((t) => (
        <BurstMark key={t} x={xOf(t)} y={y} />
      ))}
      <BurstMark x={xOf(EXAMPLE.length)} y={y} next />
    </Box>
  )
}

/** The average: the rotation's Energy as one bar, against what its Bursts need */
function AverageBar({ total, needed }: { total: number; needed: number }) {
  const { t } = useTranslation('page_team')
  const scale = Math.max(total, needed) * 1.08
  const share = total / EXAMPLE.bursts.length
  return (
    <Box sx={{ width: '100%', py: 1 }}>
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 12,
          color: 'text.secondary',
          mb: 0.5,
          ...numSx,
        }}
      >
        <span>
          {t('teamOpt.timedEr.total', 'Rotation total')}{' '}
          <Box component="span" sx={{ color: 'text.primary', fontWeight: 700 }}>
            {Math.round(total)}
          </Box>
        </span>
        <span>
          {t('teamOpt.timedEr.needed', {
            defaultValue: '2 Bursts need {{needed}}',
            needed,
          })}
        </span>
      </Box>
      <Box
        sx={{
          position: 'relative',
          height: 22,
          borderRadius: 1,
          overflow: 'hidden',
          bgcolor: (theme) => alpha(theme.palette.text.primary, 0.07),
        }}
      >
        <Box
          sx={(theme) => ({
            position: 'absolute',
            inset: 0,
            width: `${(total / scale) * 100}%`,
            borderRadius: 1,
            // (each particle a segment of it)
            backgroundImage: `repeating-linear-gradient(90deg, ${alpha(ELEMENT(theme), 0.8)} 0 calc(10% - 2px), transparent calc(10% - 2px) 10%)`,
            transition: 'width .2s',
          })}
        />
        {/* (split evenly between the two Bursts) */}
        <Box
          sx={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: `calc(${(share / scale) * 100}% - 2px)`,
            width: 4,
            bgcolor: tokens.inset,
          }}
        />
        <Box
          sx={{
            position: 'absolute',
            top: -2,
            bottom: -2,
            left: `${(needed / scale) * 100}%`,
            borderLeft: '2px dashed',
            borderColor: 'text.primary',
          }}
        />
      </Box>
      {/* (what it gives each Burst: an even share of the whole, whenever it lands) */}
      <BurstTiles
        tiles={EXAMPLE.bursts.map((at, i) => {
          const half = EXAMPLE.particles.length / EXAMPLE.bursts.length
          return {
            at,
            energy: share,
            dots: EXAMPLE.particles
              .slice(i * half, (i + 1) * half)
              .map((t) => ({ id: `${t}`, lost: false })),
          }
        })}
      />
    </Box>
  )
}

/**
 * Each Burst's Energy: the particles it had (hollow: lost to a full gauge), and the Energy it
 * had against its cost
 */
function BurstTiles({
  tiles,
}: {
  tiles: { at: number; energy: number; dots: { id: string; lost: boolean }[] }[]
}) {
  const { t } = useTranslation('page_team')
  return (
    <Box sx={{ display: 'flex', gap: 0.75, mt: 1.25, width: '100%' }}>
      {tiles.map((tile, i) => {
        const ok = tile.energy >= EXAMPLE.cost - 1e-9
        return (
          <Box
            key={tile.at}
            sx={(theme) => ({
              flex: 1,
              minWidth: 0,
              px: 1,
              py: 0.75,
              borderRadius: 1,
              fontSize: 12,
              ...numSx,
              bgcolor: alpha(
                ok ? theme.palette.text.primary : theme.palette.error.main,
                ok ? 0.05 : 0.1
              ),
              boxShadow: ok
                ? 'none'
                : `inset 0 0 0 1px ${alpha(theme.palette.error.main, 0.4)}`,
            })}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 0.5,
              }}
            >
              <span>
                {t('teamOpt.timedEr.burstN', {
                  defaultValue: 'Burst {{n}}',
                  n: i + 1,
                })}
              </span>
              <Box
                component="span"
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.25,
                  fontWeight: 700,
                  color: ok ? 'success.main' : 'error.main',
                  '& svg': { fontSize: 14 },
                }}
              >
                {Math.floor(Math.min(tile.energy, EXAMPLE.cost) + 1e-9)}/
                {EXAMPLE.cost}
                {ok ? <CheckRoundedIcon /> : <CloseRoundedIcon />}
              </Box>
            </Box>
            <Box
              aria-hidden
              sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.625 }}
            >
              {tile.dots.map((dot) => (
                <Box
                  key={dot.id}
                  sx={(theme) => ({
                    width: 9,
                    height: 9,
                    borderRadius: '50%',
                    bgcolor: dot.lost ? 'transparent' : ELEMENT(theme),
                    boxShadow: dot.lost
                      ? `inset 0 0 0 1.5px ${alpha(ELEMENT(theme), 0.75)}`
                      : 'none',
                  })}
                />
              ))}
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}

/** The timed way: the gauge as the example plays, each Burst's Energy then, what a full gauge lost */
function GaugeSketch({ play }: { play: ReturnType<typeof playExample> }) {
  const top = 30
  const height = 96
  const base = top + height
  const yOf = (energy: number) => base - (energy / EXAMPLE.cost) * height
  const line = play.points.map((p) => `${xOf(p.t)},${yOf(p.energy)}`)
  // (a step line: flat until each change)
  const steps: string[] = []
  play.points.forEach((p, i) => {
    const prev = play.points[i - 1]
    if (prev) steps.push(`${xOf(p.t)},${yOf(prev.energy)}`)
    steps.push(line[i]!)
  })
  const path = steps.join(' ')
  return (
    <Box component="svg" viewBox="0 0 560 162" sx={sketchSx}>
      <line
        x1={xOf(0)}
        x2={xOf(EXAMPLE.length)}
        y1={yOf(EXAMPLE.cost)}
        y2={yOf(EXAMPLE.cost)}
        stroke="currentColor"
        strokeOpacity="0.45"
        strokeDasharray="5 4"
      />
      <text x="2" y={yOf(EXAMPLE.cost) + 5} fontSize="13" className="muted">
        {EXAMPLE.cost}
      </text>
      <text x="2" y={base + 5} fontSize="13" className="muted">
        0
      </text>
      <polygon
        className="fill"
        points={`${path} ${xOf(EXAMPLE.length)},${base} ${xOf(0)},${base}`}
      />
      <polyline className="gauge" points={path} fill="none" strokeWidth="2.2" />
      {/* each particle: on the gauge where it landed; hollow when a full gauge lost it */}
      {play.arrivals.map((a) => {
        const wasted = a.kept < play.gain - 1e-9
        return (
          <circle
            key={a.t}
            cx={xOf(a.t)}
            cy={yOf(a.after)}
            r="5"
            className={wasted ? 'orbLost' : 'orb'}
            strokeWidth={wasted ? 1.8 : 0}
          />
        )
      })}
      {/* what a full gauge could not take: spilling over the full line */}
      {play.arrivals.map((a) => {
        const spilled = play.gain - a.kept
        if (spilled < 1e-9) return null
        const h = (spilled / EXAMPLE.cost) * height
        return (
          <rect
            key={`spill${a.t}`}
            x={xOf(a.t) - 6}
            y={yOf(EXAMPLE.cost) - h - 6}
            width="12"
            height={h}
            rx="2"
            className="spill"
          />
        )
      })}
      {/* each Burst: its Energy when it's cast */}
      {play.casts.map((c, i) => {
        const ok = c.energy >= EXAMPLE.cost - 1e-9
        const next = i === play.casts.length - 1
        return (
          <g key={c.t}>
            {/* (what it lacks: from its Energy up to the cost) */}
            {!ok && (
              <rect
                x={xOf(c.t) - 7}
                y={yOf(EXAMPLE.cost)}
                width="14"
                height={yOf(c.energy) - yOf(EXAMPLE.cost)}
                rx="2"
                className="missing"
              />
            )}
            <BurstMark x={xOf(c.t)} y={base + 18} next={next} />
            <text
              x={xOf(c.t) + (next ? -12 : 12)}
              y={yOf(Math.max(c.energy, EXAMPLE.cost * 0.35)) - 8}
              fontSize="17"
              fontWeight="700"
              textAnchor={next ? 'end' : 'start'}
              className={ok ? 'good' : 'bad'}
            >
              {Math.floor(c.energy + 1e-9)}/{EXAMPLE.cost}
            </text>
          </g>
        )
      })}
    </Box>
  )
}

/** The method switch in miniature, the way back pointed at */
function SegmentedSketch({ left, right }: { left: string; right: string }) {
  return (
    <Box
      aria-hidden
      sx={{
        display: 'inline-flex',
        p: 0.375,
        gap: 0.375,
        borderRadius: tokens.radius.control,
        border: hairline,
        bgcolor: tokens.inset,
        fontSize: 12,
        fontWeight: 600,
        ...numSx,
      }}
    >
      <Box
        sx={(theme) => ({
          px: 1,
          py: 0.375,
          borderRadius: 1,
          color: 'text.primary',
          boxShadow: `inset 0 0 0 1.5px ${alpha(theme.palette.text.primary, 0.55)}`,
          ...quickSx,
        })}
      >
        {left}
      </Box>
      <Box
        sx={{
          px: 1,
          py: 0.375,
          borderRadius: 1,
          color: 'text.secondary',
          bgcolor: tokens.raised,
        }}
      >
        {right}
      </Box>
    </Box>
  )
}
