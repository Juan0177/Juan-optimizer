import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import {
  Box,
  CircularProgress,
  LinearProgress,
  Link,
  Typography,
} from '@mui/material'
import type { TFunction } from 'i18next'
import type { MutableRefObject, ReactNode } from 'react'
import { Fragment, useEffect, useReducer, useSyncExternalStore } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Panel } from '../../../../TeamOptimize/ui'
import type { EquippedVerdict } from '../equippedVerdict'

/** A minimum the run's artifacts cannot reach in any build */
export type UnmetConstraint = { key: string; name: ReactNode; minimum: string }

export type BuildStatus = {
  type: 'active' | 'inactive'
  tested: number // tested, including `failed`
  failed: number // tested but fail the filter criteria, e.g., not enough EM
  skipped: number
  total: number
  /** Every combination, set rules not applied (the GPU's sweep), until `total` is known */
  upper?: number
  testedPerSecond: number // number of configs tested in the last second (none are skipped)
  skippedPerSecond: number // number of configs skipped in the last second (none are tested)
  startTime?: number
  finishTime?: number
  /** Builds a finished run found (unset while running, and for a cancelled run) */
  found?: number
  /** With none found, the minimums out of reach of the run's artifacts */
  unmet?: UnmetConstraint[]
  /** When no build found beats the equipped one: it, and what keeps it out of the results */
  equipped?: EquippedVerdict
}

/** Build status published outside of React state (see TabOptimize) */
export type BuildStatusStore = {
  get: () => BuildStatus
  set: (status: BuildStatus) => void
  subscribe: (listener: () => void) => () => void
}

// The site's language (English by default): "2,896 / 47.7K" in English, "2896 / 47,7K" in Italian
function counter(language: string) {
  const locale = language.startsWith('it') ? 'it' : 'en-US'
  const compact = new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumSignificantDigits: 3,
  })
  const plain = new Intl.NumberFormat(locale)
  /** 2,896 / 47.7K / 331M / 5.98B */
  return (n: number): string => {
    if (!Number.isFinite(n)) return '–'
    return n < 10_000 ? plain.format(Math.round(n)) : compact.format(n)
  }
}
/** 820 ms / 7.8 s / 1 min 12 s */
function duration(t: TFunction, ms: number, language = 'en'): string {
  if (!Number.isFinite(ms) || ms < 0) return '–'
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000)
    return `${(ms / 1000).toLocaleString(language.startsWith('it') ? 'it' : 'en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`
  const s = Math.round(ms / 1000)
  return t('page_character_optimize:minutesSeconds', {
    defaultValue: '{{m}} min {{s}} s',
    m: Math.floor(s / 60),
    s: s % 60,
  })
}

const Shown = ({ node }: { node: ReactNode }) => <>{node}</>

/**
 * Progress / result of the optimizer run. While a run is active it re-renders
 * itself (10x per second) from the live solver status; nothing else in the tab
 * re-renders for progress.
 */
export default function BuildAlert({
  store,
  live,
  characterName,
  onEditConstraints,
}: {
  store: BuildStatusStore
  /** Live progress of the running solver; polled while the status is active */
  live?: MutableRefObject<Omit<BuildStatus, 'type'> | undefined>
  characterName: ReactNode
  onEditConstraints?: () => void
}) {
  const { t, i18n } = useTranslation('page_character_optimize')
  const count = counter(i18n?.language ?? 'en')
  const status = useSyncExternalStore(store.subscribe, store.get)
  const [, tick] = useReducer((x: number) => x + 1, 0)
  useEffect(() => {
    if (status.type !== 'active' || !live) return
    const id = setInterval(tick, 100)
    return () => clearInterval(id)
  }, [status.type, live])
  const {
    type,
    tested,
    failed,
    skipped,
    total,
    upper,
    testedPerSecond,
    skippedPerSecond,
    startTime,
    finishTime,
    found,
    unmet,
    equipped,
  } =
    status.type === 'active' && live?.current
      ? { ...live.current, type: status.type }
      : status

  const active = type !== 'inactive'
  if (!active && !(tested + skipped) && found === undefined) return null

  const hasTotal = Number.isFinite(total) && total > 0
  // (the GPU's sweep before the exact total: a share of every combination, never shown as a count)
  const hasUpper = !hasTotal && Number.isFinite(upper) && (upper ?? 0) > 0
  const checked = tested + skipped
  const progress = hasTotal
    ? Math.min(100, (checked / total) * 100)
    : hasUpper
      ? Math.min(100, (checked / upper!) * 100)
      : 0
  const elapsed = (finishTime ?? performance.now()) - (startTime ?? Number.NaN)
  const noBuild = !active && (found ?? tested - failed) <= 0

  let icon: ReactNode
  let title: ReactNode
  let summary: ReactNode = null
  let details: ReactNode
  let bar: ReactNode
  if (active) {
    const rate = testedPerSecond + skippedPerSecond
    icon = <CircularProgress size={18} thickness={5} color="primary" />
    // One title for the whole run (it is what gets announced); the summary
    // tells the setup phase apart
    title = (
      <Trans
        t={t}
        i18nKey="buildAlert.optimizing"
        defaults="Optimizing <0/>…"
        components={[<Shown key="name" node={characterName} />]}
      />
    )
    summary = hasTotal ? (
      <>
        {t('buildAlert.checkedOf', {
          defaultValue: '{{checked}} of {{total}}',
          checked: count(checked),
          total: count(total),
        })}
        {' · '}
        {Math.floor(progress)}%
      </>
    ) : hasUpper ? (
      <>{Math.floor(progress)}%</>
    ) : (
      t('buildAlert.preparing', 'Preparing…')
    )
    details = (
      <>
        {duration(t, elapsed, i18n?.language)}
        {hasTotal && !!skipped && (
          <>
            {' '}
            ·{' '}
            {t('buildAlert.skipped', {
              defaultValue: '{{skipped}} skipped by pruning',
              skipped: count(skipped),
            })}
          </>
        )}
        {hasTotal && rate > 0 && (
          <>
            {' '}
            ·{' '}
            {t('buildAlert.rate', {
              defaultValue: '{{rate}} combinations/s',
              rate: count(rate),
            })}
          </>
        )}
      </>
    )
    bar = (
      <LinearProgress
        variant={hasTotal || hasUpper ? 'determinate' : 'indeterminate'}
        value={progress}
        color="primary"
        aria-label={t('buildAlert.progress', 'Optimization progress')}
        sx={{ height: 4, borderRadius: 2 }}
      />
    )
  } else {
    // A rate over a sub-second run is noise rather than information
    const rate = elapsed >= 1000 ? (checked / elapsed) * 1000 : Number.NaN
    icon = noBuild ? (
      <WarningAmberRoundedIcon color="warning" fontSize="small" />
    ) : (
      <CheckCircleRoundedIcon color="success" fontSize="small" />
    )
    title = noBuild ? (
      t('buildAlert.noBuild', 'No build meets your constraints')
    ) : (
      <Trans
        t={t}
        i18nKey="buildAlert.checkedFor"
        values={{ checked: count(checked) }}
        defaults="Checked {{checked}} combinations for <0/>"
        components={[<Shown key="name" node={characterName} />]}
      />
    )
    summary = duration(t, elapsed, i18n?.language)
    details = noBuild ? (
      <>
        {unmet?.length ? (
          <>
            {t(
              'buildAlert.unreachable',
              'Out of reach with the artifacts this run may use:'
            )}{' '}
            {unmet.map(({ key, name, minimum }, i) => (
              <Fragment key={key}>
                {i > 0 && ', '}
                <Box
                  component="span"
                  sx={{ color: 'warning.main', fontWeight: 600 }}
                >
                  {name} ≥ {minimum}
                </Box>
              </Fragment>
            ))}
          </>
        ) : checked ? (
          t(
            'buildAlert.noneMeet',
            '{{checked}} combinations checked · none meet the artifact set and stat constraints together',
            { checked: count(checked) }
          )
        ) : (
          t(
            'buildAlert.noneCheckable',
            'No combination can meet the artifact set and stat constraints, so none was checked'
          )
        )}
        {onEditConstraints && (
          <>
            {' · '}
            <Link
              component="button"
              variant="body2"
              onClick={onEditConstraints}
              sx={{ verticalAlign: 'baseline' }}
            >
              {t('buildAlert.editConstraints', 'Edit constraints')}
            </Link>
          </>
        )}
      </>
    ) : (
      <>
        {t('buildAlert.tested', {
          defaultValue: '{{tested}} tested',
          tested: count(tested),
        })}
        {!!skipped && (
          <>
            {' '}
            ·{' '}
            {t('buildAlert.skipped', {
              defaultValue: '{{skipped}} skipped by pruning',
              skipped: count(skipped),
            })}
          </>
        )}
        {Number.isFinite(rate) && (
          <>
            {' '}
            ·{' '}
            {t('buildAlert.rate', {
              defaultValue: '{{rate}} combinations/s',
              rate: count(rate),
            })}
          </>
        )}
      </>
    )
    // Same height as the progress bar, so the page does not jump when a run ends
    bar = (
      <LinearProgress
        variant="determinate"
        value={100}
        color={noBuild ? 'warning' : 'success'}
        aria-hidden
        sx={{ height: 4, borderRadius: 2, opacity: 0.5 }}
      />
    )
  }

  return (
    <Panel
      sx={{
        display: 'grid',
        gridTemplateColumns: '20px minmax(0, 1fr) auto',
        alignItems: 'center',
        columnGap: 1.25,
        rowGap: 0.75,
        py: 1.25,
      }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'center' }}>{icon}</Box>
      {/* Only the title is announced; the ticking numbers would be noise */}
      <Typography role="status" sx={{ fontWeight: 600 }}>
        {title}
      </Typography>
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
      >
        {summary}
      </Typography>
      <Box sx={{ gridColumn: '2 / -1' }}>{bar}</Box>
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ gridColumn: '2 / -1', fontVariantNumeric: 'tabular-nums' }}
      >
        {details}
      </Typography>
      {!active && !noBuild && equipped && (
        <Typography variant="body2" sx={{ gridColumn: '2 / -1' }}>
          <EquippedNote verdict={equipped} />
        </Typography>
      )}
    </Panel>
  )
}

/** The equipped build is the best there is, or what keeps it out of the run's results */
function EquippedNote({ verdict }: { verdict: EquippedVerdict }) {
  const { t } = useTranslation('page_character_optimize')
  const { value, best, unmet, outside, sets } = verdict
  if (!unmet.length && !outside && !sets)
    return t(
      'buildAlert.equippedBest',
      'Your equipped build is already the best for this target'
    )
  const reasons: ReactNode[] = [
    ...unmet.map(({ key, name, minimum }) => (
      <Box key={key} component="span" sx={{ color: 'warning.main' }}>
        {t('buildAlert.equippedMisses', 'it misses')} {name} ≥ {minimum}
      </Box>
    )),
    ...(outside
      ? [
          t('buildAlert.equippedOutside', {
            count: outside,
            defaultValue_one:
              '{{count}} of its artifacts is excluded or filtered out (main stat, level)',
            defaultValue_other:
              '{{count}} of its artifacts are excluded or filtered out (main stat, level)',
          }),
        ]
      : []),
    ...(sets
      ? [t('buildAlert.equippedSets', 'its sets go against the set rules')]
      : []),
  ]
  const more = best > 0 ? ((value / best - 1) * 100).toFixed(1) : undefined
  return (
    <>
      {more && Number(more) > 0
        ? t('buildAlert.equippedHigher', {
            more,
            defaultValue:
              'Your equipped build scores {{more}}% more, but these settings leave it out:',
          })
        : t(
            'buildAlert.equippedLeftOut',
            'Your equipped build scores as much, but these settings leave it out:'
          )}{' '}
      {reasons.map((reason, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list per render
        <Fragment key={i}>
          {i > 0 && ' · '}
          {reason}
        </Fragment>
      ))}
    </>
  )
}
