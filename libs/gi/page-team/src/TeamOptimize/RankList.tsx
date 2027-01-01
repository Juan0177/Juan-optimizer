import {
  Fold,
  InfoTooltipInline,
  LeftToRight,
} from '@genshin-optimizer/common/ui'
import type {
  KqmCatchUp,
  KqmOption,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { kqmSetsId } from '@genshin-optimizer/engine/optimizers/kqm'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { KQM_SUBSTAT_ROLLS } from '@genshin-optimizer/gi/solver'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { CharacterName, statName } from '@genshin-optimizer/gi/ui'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded'
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { formatRate, localizeDecimal } from './format'
import { artifactStatValue } from './KqmBuildView'
import { type Live, useLive } from './livePick'
import {
  AnimatedNumber,
  ease,
  finePointer,
  prefersReducedMotion,
  reducedMotion,
} from './motion'
import { focusSx, hairline, numSx, quickSx, tokens, type } from './ui'

/** A substat's short name in the "+N stat" detail (English; `teamOpt.kqm.short.*` in the site's language) */
const shortStat: Record<string, string> = {
  critRate_: 'CR',
  critDMG_: 'CD',
  enerRech_: 'ER',
  eleMas: 'EM',
  atk_: 'ATK',
  atk: 'ATK',
  hp_: 'HP',
  hp: 'HP',
  def_: 'DEF',
  def: 'DEF',
}
/** A translation: its key, its English text, the values it takes */
type Translate = (
  key: string,
  english: string,
  values?: Record<string, unknown>
) => string

/** How far an option is behind the ranking's best, in substat rolls: one line */
export function behindText(
  tr: Translate,
  gap: KqmCatchUp | undefined,
  rank: number
): string {
  if (rank === 0) return tr('teamOpt.kqm.best', 'Best')
  if (!gap) return '—'
  if (gap.status === 'tied') return tr('teamOpt.kqm.tie', 'Tie')
  if (gap.status === 'limit')
    return tr('teamOpt.kqm.outOfReach', 'Out of reach')
  return tr('teamOpt.kqm.rollsBehind', '{{count}} rolls behind', {
    count: Number((Math.ceil(gap.count * 10) / 10).toFixed(1)),
  })
}

function Behind({ gap, rank }: { gap?: KqmCatchUp; rank: number }) {
  const { t } = useTranslation('page_team')
  const text = behindText(
    (key, english, values) =>
      t(key, { defaultValue: english, ...values }) as string,
    gap,
    rank
  )
  const quiet = (
    <Typography
      sx={{
        fontSize: 12.5,
        color: rank === 0 ? 'text.secondary' : 'text.disabled',
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </Typography>
  )
  if (rank === 0 || !gap) return quiet
  const detail = Object.entries(gap.rolls)
    .filter(([, n]) => n > 1e-5)
    .map(
      ([key, n]) =>
        `+${artifactStatValue(key, n * KQM_SUBSTAT_ROLLS[key as keyof typeof KQM_SUBSTAT_ROLLS])} ${shortStat[key] ? t(`teamOpt.kqm.short.${key}`, shortStat[key]) : statName(key)}`
    )
    .join(' · ')
  return (
    <Tooltip
      arrow
      title={
        <Box sx={{ maxWidth: 280 }}>
          {gap.status === 'limit'
            ? t(
                'teamOpt.kqm.outOfReachTip',
                'Even with the most rolls each substat can take, it does not match #1.'
              )
            : gap.status === 'tied'
              ? t('teamOpt.kqm.tieTip', 'As good as #1.')
              : t('teamOpt.kqm.matchBest', 'Matches #1 with')}
          {gap.status === 'matched' && detail && (
            <Box sx={{ mt: 0.25, fontWeight: 600, ...numSx }}>{detail}</Box>
          )}
          <Box sx={{ mt: 0.75, color: 'text.secondary' }}>
            {t(
              'teamOpt.kqm.behindTipStandard',
              'Substat rolls added to this build, each worth one of its artifact standard’s rolls; same teammates. ER requirements and per-substat caps still apply.'
            )}
          </Box>
        </Box>
      }
    >
      <Typography
        sx={{
          cursor: 'help',
          fontSize: 13,
          fontWeight: gap.status === 'matched' ? 600 : 500,
          color: gap.status === 'matched' ? 'text.primary' : 'text.secondary',
          whiteSpace: 'nowrap',
          ...numSx,
        }}
      >
        {text}
      </Typography>
    </Tooltip>
  )
}

/** A ranked option as the rankings show it (KQM's, or Team optimize's from the inventory) */
export type RankOption = Pick<
  KqmOption,
  'weapon' | 'sets' | 'total' | 'unmet' | 'behind' | 'shortfalls' | 'takenFrom'
>

/** The first rows shown; the rest open below them */
const FIRST_ROWS = 8

/** How long rows take to their new place, the picked row's ring and the figures with them (ms) */
const MOVE_MS = 380

/** The picked option's team damage: only the "vs picked" cells follow it, not their whole rows */
const PickedTotal = createContext(0)

/** What switching to an option changes, against the one picked ("Picked" on that one) */
function SwitchChange({ picked, total }: { picked: boolean; total: number }) {
  const { t } = useTranslation('page_team')
  const against = useContext(PickedTotal)
  const change = against > 0 ? total / against - 1 : 0
  const flat = Math.abs(change) < 0.0005
  return (
    <Typography
      sx={(theme) => ({
        fontSize: 13,
        fontWeight: picked || change > 0 ? 600 : 500,
        whiteSpace: 'nowrap',
        color: picked
          ? 'text.secondary'
          : flat
            ? 'text.disabled'
            : change > 0
              ? theme.palette.success.light
              : 'text.secondary',
        ...numSx,
      })}
    >
      {picked
        ? t('teamOpt.kqm.picked', 'Picked')
        : flat
          ? '±0%'
          : `${change > 0 ? '+' : '−'}${Math.abs(change * 100).toFixed(1)}%`}
    </Typography>
  )
}

// rank, equipment, its bar with the team's damage at its end, the change from the pick; a narrow
// list (a phone, a column beside others): the bar on its own line under the name
const columns = '24px minmax(0, 1fr) 72px'
const wide = '@container (min-width: 600px)'
const wideColumns = '28px minmax(0, 1fr) minmax(220px, 1fr) 84px'

/**
 * How much of #1's damage an option deals, from nothing to all of it: a bar as long as the share
 * beside it says. It slides to a new length (its transform alone: nothing is drawn again).
 */
function ShareBar({
  share,
  tone,
  rank,
}: {
  share: number
  tone: 'best' | 'rest' | 'unmet'
  rank: number
}) {
  const hidden = `${Math.round((1 - Math.max(0, Math.min(1, share))) * 1000) / 10}%`
  return (
    <LeftToRight>
      {' '}
      <Box
        aria-hidden
        className="mirrored-bar"
        sx={{
          flex: '1 1 auto',
          minWidth: 40,
          height: 10,
          borderRadius: '5px',
          bgcolor: alpha(giTokens.parchment, 0.07),
          overflow: 'hidden',
        }}
      >
        <Box
          className="rank-bar"
          style={{ transform: `translateX(-${hidden})` }}
          sx={(theme) => ({
            height: '100%',
            borderRadius: '5px',
            bgcolor:
              tone === 'unmet'
                ? alpha(theme.palette.warning.main, 0.42)
                : alpha(giTokens.parchment, tone === 'best' ? 0.72 : 0.36),
            '@keyframes rankBarGrow': {
              from: { transform: 'translateX(-100%)' },
            },
            animation: `rankBarGrow .5s ${ease.silk} ${Math.min(rank, 8) * 25}ms backwards`,
            transition: `transform ${MOVE_MS}ms ${ease.silk}, background-color .15s`,
            [reducedMotion]: { animation: 'none', transition: 'none' },
          })}
        />
      </Box>
    </LeftToRight>
  )
}

/** A row, drawn again only when what it shows changes: picking another draws the two rows it is about */
const RankRow = memo(function RankRow<O extends RankOption>({
  option,
  id,
  rank,
  best,
  active,
  current,
  disabled,
  rotationTime,
  label,
  preview,
  onPick,
}: {
  option: O
  id: string
  rank: number
  /** #1's team damage */
  best: number
  active: boolean
  /** The one the others are compared with: the active one, else the first */
  current: boolean
  disabled: boolean
  rotationTime?: number
  label: (option: O, note?: ReactNode) => ReactNode
  preview?: (option: O) => ReactNode
  onPick: (option: O) => void
}) {
  const { t, i18n } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const share = best > 0 ? option.total / best : 0
  const extra = preview?.(option)
  const far = !!option.behind && rank > 0 && !option.unmet
  const note =
    option.takenFrom || far ? (
      <Box
        sx={{
          mt: 0.125,
          '& p': { fontSize: 11.5, fontWeight: 500, color: 'text.secondary' },
        }}
      >
        {/* (a one-copy weapon a teammate holds: its total is the team's after the swap) */}
        {option.takenFrom && (
          <Typography component="p" noWrap>
            {t('teamOpt.kqm.takenFrom', 'Taken from')}{' '}
            <CharacterName characterKey={option.takenFrom} gender={gender} />
          </Typography>
        )}
        {/* (KQM's: how many rolls it is from #1) */}
        {far && <Behind gap={option.behind} rank={rank} />}
      </Box>
    ) : undefined
  return (
    <Box data-rank-row={id} sx={{ position: 'relative' }}>
      <ButtonBase
        aria-pressed={active}
        disabled={disabled}
        onClick={() => onPick(option)}
        sx={(theme) => ({
          display: 'grid',
          gridTemplateColumns: columns,
          [wide]: { gridTemplateColumns: wideColumns },
          alignItems: 'center',
          columnGap: 1.25,
          rowGap: 0.75,
          px: 1.25,
          // (room for the control at its end)
          pr: extra ? 5.5 : 1.25,
          py: 1,
          minHeight: 56,
          width: '100%',
          textAlign: 'left',
          borderRadius: '12px',
          // (a hairline between rows)
          boxShadow: rank > 0 ? `inset 0 1px 0 ${tokens.hairline}` : 'none',
          ...quickSx,
          '&:hover': { bgcolor: alpha(giTokens.parchment, 0.035) },
          '&:hover .rank-bar': { filter: 'brightness(1.2)' },
          '&:active:not(.Mui-disabled)': { transform: 'scale(.99)' },
          '& img': { transition: `transform .3s ${ease.spring}` },
          [finePointer]: {
            '&:hover img:first-of-type': { transform: 'scale(1.06)' },
          },
          '&.Mui-focusVisible': {
            outline: `2px solid ${alpha(theme.palette.text.primary, 0.8)}`,
            outlineOffset: -2,
          },
        })}
      >
        {/* its rank: #1 on a solid badge */}
        <Box
          sx={{
            width: 22,
            height: 22,
            borderRadius: '50%',
            display: 'grid',
            placeItems: 'center',
            fontSize: 11.5,
            fontWeight: 700,
            ...numSx,
            ...(rank === 0
              ? { bgcolor: giTokens.parchment, color: '#121214' }
              : {
                  color: active ? 'text.primary' : 'text.secondary',
                  boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, active ? 0.4 : 0.12)}`,
                }),
          }}
        >
          {rank + 1}
        </Box>
        <Box sx={{ minWidth: 0 }}>{label(option, note)}</Box>
        {/* its bar, the team's damage at its end (a phone: under its name) */}
        <Box
          sx={{
            gridColumn: '2 / -1',
            gridRow: 2,
            [wide]: { gridColumn: 'auto', gridRow: 'auto' },
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            minWidth: 0,
          }}
        >
          <ShareBar
            share={share}
            tone={option.unmet ? 'unmet' : rank === 0 ? 'best' : 'rest'}
            rank={rank}
          />
          <Box
            sx={{
              flex: '0 0 auto',
              width: 118,
              whiteSpace: 'nowrap',
              textAlign: 'right',
              ...numSx,
            }}
          >
            <Typography
              component="span"
              sx={{ fontSize: 14, fontWeight: 650, letterSpacing: '-0.01em' }}
            >
              <AnimatedNumber
                value={option.total}
                format={(total) => formatRate(total, rotationTime)}
                duration={MOVE_MS}
              />
            </Typography>
            <Typography
              component="span"
              sx={{ fontSize: 11.5, color: 'text.secondary', ml: 0.75 }}
            >
              {localizeDecimal((share * 100).toFixed(1), i18n?.language)}%
            </Typography>
          </Box>
        </Box>
        <Box
          sx={{
            gridColumn: 3,
            gridRow: 1,
            [wide]: { gridColumn: 'auto', gridRow: 'auto' },
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            minWidth: 0,
          }}
        >
          {option.unmet ? (
            <Tooltip
              arrow
              title={
                option.shortfalls?.length ? (
                  <Box component="span" sx={{ display: 'grid' }}>
                    {option.shortfalls.map((s, k) => (
                      // (whose: a teammate's ER can hang on this member's weapon, Favonius' particles)
                      <span key={k}>
                        {s.characterKey && (
                          <>
                            <CharacterName
                              characterKey={s.characterKey}
                              gender={gender}
                            />
                            {' · '}
                          </>
                        )}
                        {`${statName(s.path.at(-1) ?? '')}: ${artifactStatValue(s.path.at(-1) ?? '', s.value)} / ${artifactStatValue(s.path.at(-1) ?? '', s.min)}`}
                      </span>
                    ))}
                  </Box>
                ) : (
                  t(
                    'teamOpt.kqm.optionFurther',
                    'Further from the team’s requirements than the chosen build'
                  )
                )
              }
            >
              <WarningAmberRoundedIcon
                aria-label={t(
                  'teamOpt.kqm.requirementsUnmet',
                  'Requirements unmet'
                )}
                sx={{ fontSize: 17, color: 'warning.main' }}
              />
            </Tooltip>
          ) : (
            <SwitchChange picked={current} total={option.total} />
          )}
        </Box>
      </ButtonBase>
      {extra && (
        <Box
          sx={{
            position: 'absolute',
            right: 6,
            top: '50%',
            transform: 'translateY(-50%)',
          }}
        >
          {extra}
        </Box>
      )}
    </Box>
  )
}) as <O extends RankOption>(props: {
  option: O
  id: string
  rank: number
  best: number
  active: boolean
  current: boolean
  disabled: boolean
  rotationTime?: number
  label: (option: O, note?: ReactNode) => ReactNode
  preview?: (option: O) => ReactNode
  onPick: (option: O) => void
}) => JSX.Element

/**
 * Rows that change places glide there, new ones fade in, and the ring glides to the picked row.
 * Transforms only: while they play, the page is not laid out again.
 */
function useRowMotion(order: string, picked: string | undefined) {
  const list = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const tops = useRef<Map<string, number>>()
  const latest = useRef(picked)
  latest.current = picked
  const placeRing = useCallback((glide: boolean) => {
    const [box, mark] = [list.current, ring.current]
    if (!box || !mark) return
    const row = [...box.querySelectorAll<HTMLElement>('[data-rank-row]')].find(
      (x) => x.dataset['rankRow'] === latest.current
    )
    const height = row?.offsetHeight
    mark.style.transition = glide
      ? `transform ${MOVE_MS}ms ${ease.silk}, height ${MOVE_MS}ms ${ease.silk}, opacity .15s`
      : 'none'
    mark.style.opacity = row && height ? '1' : '0'
    if (!row || !height) return
    mark.style.height = `${height}px`
    mark.style.transform = `translateY(${topIn(row, box)}px)`
  }, [])
  // (its place before the rows glide: their own movement is not in `offsetTop`)
  useLayoutEffect(() => {
    placeRing(!!tops.current && !prefersReducedMotion())
  }, [picked, order, placeRing])
  useLayoutEffect(() => {
    const box = list.current
    if (!box) return
    const before = tops.current
    const now = new Map<string, number>()
    for (const row of box.querySelectorAll<HTMLElement>('[data-rank-row]')) {
      const id = row.dataset['rankRow'] ?? ''
      const top = topIn(row, box)
      now.set(id, top)
      if (!before || !row.animate || prefersReducedMotion()) continue
      const from = before.get(id)
      if (from === undefined)
        row.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: MOVE_MS,
          easing: 'ease-out',
        })
      else if (Math.abs(from - top) > 1)
        row.animate(
          [{ transform: `translateY(${from - top}px)` }, { transform: 'none' }],
          { duration: MOVE_MS, easing: ease.silk }
        )
    }
    tops.current = now
  }, [order])
  useLayoutEffect(() => {
    const box = list.current
    if (!box || typeof ResizeObserver === 'undefined') return undefined
    let width = box.offsetWidth
    const watch = new ResizeObserver(() => {
      if (box.offsetWidth === width) return
      width = box.offsetWidth
      placeRing(false)
    })
    watch.observe(box)
    return () => watch.disconnect()
  }, [placeRing])
  return { list, ring }
}
/** Where a row starts in the list (also one in the folded part) */
const topIn = (row: HTMLElement, box: HTMLElement) => {
  let top = 0
  for (
    let el: HTMLElement | null = row;
    el && el !== box;
    el = el.offsetParent as HTMLElement | null
  )
    top += el.offsetTop
  return top
}

/**
 * A ranking of weapons or sets, the best first: how much of #1's damage each deals, and what
 * switching to it changes. A click marks its row at once (`live`); what the pick changes on the
 * page follows.
 */
export function RankList<O extends RankOption, P>({
  options,
  rotationTime,
  label,
  live,
  selected,
  onSelect,
  disabled,
  preview,
  rowKey = defaultRowKey,
}: {
  options: O[]
  rotationTime?: number
  /** Tells rows apart (default: their weapon and sets) */
  rowKey?: (option: O) => string
  /** What it is, `note` under its name */
  label: (option: O, note?: ReactNode) => ReactNode
  /** The pick as just clicked */
  live: Live<P>
  selected: (option: O, pick: P) => boolean
  onSelect: (option: O) => void
  disabled: boolean
  /** A control at a row's end, beside it rather than in it (a row is the button that picks it) */
  preview?: (option: O) => ReactNode
}) {
  const { t } = useTranslation('page_team')
  const pick = useLive(live)
  const [expanded, setExpanded] = useState(false)
  const best = options.find((o) => !o.unmet)?.total ?? options[0]?.total ?? 0
  // what switching changes: against the option picked now (none picked in the list, as "Best of
  // any set": the run's own, its first)
  const pickedIndex = options.findIndex((o) => selected(o, pick))
  const pickedTotal = options[Math.max(0, pickedIndex)]?.total ?? best
  const keys = options.map(rowKey)
  const { list, ring } = useRowMotion(
    keys.join('\n'),
    pickedIndex >= 0 && (pickedIndex < FIRST_ROWS || expanded)
      ? keys[pickedIndex]
      : undefined
  )
  const latestSelect = useRef(onSelect)
  latestSelect.current = onSelect
  const onPick = useCallback((option: O) => latestSelect.current(option), [])
  const row = (option: O, i: number) => (
    <RankRow
      key={keys[i]}
      id={keys[i]}
      option={option}
      rank={i}
      best={best}
      active={i === pickedIndex}
      current={i === Math.max(0, pickedIndex)}
      disabled={disabled}
      rotationTime={rotationTime}
      label={label}
      preview={preview}
      onPick={onPick}
    />
  )
  return (
    <Box sx={{ minWidth: 0, containerType: 'inline-size' }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: columns,
          [wide]: { gridTemplateColumns: wideColumns },
          columnGap: 1.25,
          whiteSpace: 'nowrap',
          px: 1.25,
          pb: 0.75,
          alignItems: 'center',
          borderBottom: hairline,
          mb: 0.25,
        }}
      >
        <Typography sx={{ ...type.label, fontSize: 12 }}>#</Typography>
        <Typography sx={{ ...type.label, fontSize: 12 }}>
          {t('teamOpt.kqm.equipment', 'Equipment')}
        </Typography>
        <Typography
          sx={{
            ...type.label,
            fontSize: 12,
            display: 'none',
            [wide]: { display: 'block' },
          }}
        >
          {rotationTime
            ? t('teamOpt.kqm.teamDpsHeader', 'Team DPS')
            : t('teamOpt.kqm.teamDmgHeader', 'Team DMG')}
        </Typography>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 0.5,
          }}
        >
          <Typography sx={{ ...type.label, fontSize: 12 }}>
            {t('teamOpt.kqm.vsPickedHeader', 'vs picked')}
          </Typography>
          <InfoTooltipInline
            title={t(
              'teamOpt.kqm.vsPickedHeaderTip',
              'What switching to it changes the team’s damage by, against the one picked now.'
            )}
          />
        </Box>
      </Box>
      <PickedTotal.Provider value={pickedTotal}>
        <Box ref={list} sx={{ position: 'relative' }}>
          <Box
            ref={ring}
            aria-hidden
            sx={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              opacity: 0,
              pointerEvents: 'none',
              borderRadius: '12px',
              bgcolor: alpha(giTokens.parchment, 0.06),
              boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, 0.32)}`,
            }}
          />
          {options.slice(0, FIRST_ROWS).map(row)}
          {options.length > FIRST_ROWS && (
            <Fold in={expanded} unmountOnExit>
              {options
                .slice(FIRST_ROWS)
                .map((option, i) => row(option, i + FIRST_ROWS))}
            </Fold>
          )}
        </Box>
      </PickedTotal.Provider>
      {options.length > FIRST_ROWS && (
        <Button
          fullWidth
          size="small"
          variant="text"
          color="inherit"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          endIcon={
            <ExpandMoreIcon
              sx={{
                transition: `transform .18s ${tokens.ease}`,
                transform: expanded ? 'rotate(180deg)' : 'none',
                [reducedMotion]: { transition: 'none' },
              }}
            />
          }
          sx={{
            mt: 0.5,
            minHeight: 34,
            color: 'text.secondary',
            borderTop: hairline,
            borderRadius: 0,
            ...quickSx,
            ...focusSx,
            '&:hover': { color: 'text.primary' },
          }}
        >
          {expanded
            ? t('teamOpt.kqm.showLess', 'Show less')
            : t('teamOpt.kqm.showAll', {
                defaultValue: 'Show all {{count}}',
                count: options.length,
              })}
        </Button>
      )}
    </Box>
  )
}
const defaultRowKey = ({ weapon, sets }: RankOption) =>
  `${weapon.key}@${weapon.refinement}|${kqmSetsId(sets)}`
