import { valueString } from '@genshin-optimizer/common/util'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { Box, Skeleton, Typography } from '@mui/material'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { basicStats, mainStatCaption, resolveInfo, statName } from '../../util'

const numSx = { fontVariantNumeric: 'tabular-nums' } as const

const SHEET_STATS = [
  'hp',
  'critRate_',
  'atk',
  'critDMG_',
  'def',
  'enerRech_',
  'eleMas',
] as const
/** Four in a row: what is counted, then the percentages */
const WIDE_SHEET_STATS = [
  'hp',
  'atk',
  'def',
  'eleMas',
  'critRate_',
  'critDMG_',
  'enerRech_',
] as const
/** (their names are too long for a card) */
const SHORT_NAMES: readonly string[] = ['eleMas', 'enerRech_']

const shortNamesSx = {
  '& .stat-long, & .stat-crit .stat-long': { display: 'none' },
  '& .stat-short, & .stat-crit .stat-short': { display: 'inline' },
} as const

const show = (value: number, unit: string | undefined) =>
  unit === '%'
    ? valueString(value, unit, 1)
    : Math.round(value).toLocaleString('en-US')

/**
 * The stats a character's screen in the game lists, and its highest DMG Bonus; with `compareData`
 * the change from it. Two in a row, or (`wide`) as many as fit evenly.
 */
export function SheetStats({
  data,
  compareData,
  wide = false,
}: {
  data: UIData | undefined
  compareData?: UIData
  wide?: boolean
}) {
  const { t } = useTranslation('page_team')
  const stats = useMemo(() => {
    if (!data) return undefined
    const all = new Map(basicStats(data))
    const before = compareData && new Map(basicStats(compareData))
    const bonus = [...all]
      .filter(([key]) => /_dmg_$/.test(key) || key === 'heal_')
      .sort((a, b) => b[1].value - a[1].value)[0]
    return [
      ...(wide ? WIDE_SHEET_STATS : SHEET_STATS).flatMap((key) => {
        const calc = all.get(key)
        return calc ? [[key, calc] as const] : []
      }),
      ...(bonus?.[1].value ? [bonus] : []),
    ].map(([key, calc]) => {
      const { name, unit } = resolveInfo(calc.info)
      const change = before ? calc.value - (before.get(key)?.value ?? 0) : 0
      return {
        key,
        name: SHORT_NAMES.includes(key)
          ? mainStatCaption(key, t)
          : /_dmg_$/.test(key)
            ? statName(key).replace(/ Bonus$/, '')
            : name,
        short: /^crit|_dmg_$/.test(key) ? mainStatCaption(key, t) : undefined,
        value: show(calc.value, unit),
        change:
          Math.abs(change) > (unit === '%' ? 0.0005 : 0.5)
            ? `${change > 0 ? '+' : '−'}${show(Math.abs(change), unit)}`
            : undefined,
        up: change > 0,
      }
    })
  }, [data, compareData, wide, t])
  return (
    <Box sx={wide ? { containerType: 'inline-size' } : undefined}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          columnGap: 2,
          minHeight: wide ? undefined : 4 * 22,
          alignContent: 'start',
          fontSize: 12.5,
          lineHeight: '22px',
          ...(wide && {
            columnGap: 2.5,
            '@container (min-width: 540px)': {
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            },
            // (four in a narrow card: Hydro, its icon and % say the rest)
            '& .stat-short': { display: 'none' },
            '@container (min-width: 540px) and (max-width: 659.9px)': {
              columnGap: 1.25,
              ...shortNamesSx,
            },
            // (CRIT DMG just fits, down to where only CD does)
            '@container (min-width: 570px) and (max-width: 659.9px)': {
              '& .stat-crit .stat-long': { display: 'inline' },
              '& .stat-crit .stat-short': { display: 'none' },
            },
            // (each value beside its name: a row this wide would part them)
            '@container (min-width: 760px)': {
              '& .stat-name': { flex: '0 1 auto', mr: 0.25 },
            },
            '@container (min-width: 1240px)': {
              gridTemplateColumns: 'repeat(8, minmax(0, 1fr))',
            },
          }),
          // (a change beside each value takes the long names' room)
          ...(wide &&
            compareData && {
              '@container (max-width: 399.9px)': shortNamesSx,
              '@container (min-width: 540px) and (max-width: 799.9px)':
                shortNamesSx,
              '@container (min-width: 1240px) and (max-width: 1639.9px)':
                shortNamesSx,
            }),
        }}
      >
        {stats
          ? stats.map(({ key, name, short, value, change, up }) => (
              <Box
                key={key}
                sx={{ display: 'flex', alignItems: 'center', gap: 0.625 }}
              >
                <Box
                  sx={{
                    display: 'inline-flex',
                    fontSize: 14,
                    color: 'text.secondary',
                    flexShrink: 0,
                  }}
                >
                  <StatIcon
                    statKey={key as never}
                    iconProps={{ fontSize: 'inherit' }}
                  />
                </Box>
                <Typography
                  noWrap
                  className={`stat-name${key.startsWith('crit') ? ' stat-crit' : ''}`}
                  component="span"
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 'inherit',
                    lineHeight: 'inherit',
                    letterSpacing: 0,
                    color: 'text.secondary',
                  }}
                >
                  {wide && short ? (
                    <>
                      <span className="stat-long">{name}</span>
                      <span className="stat-short">{short}</span>
                    </>
                  ) : (
                    name
                  )}
                </Typography>
                <Box component="span" sx={{ fontWeight: 600, ...numSx }}>
                  {value}
                </Box>
                {change && (
                  <Box
                    component="span"
                    sx={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: up ? 'success.light' : 'error.light',
                      ...numSx,
                    }}
                  >
                    {change}
                  </Box>
                )}
              </Box>
            ))
          : Array.from({ length: 8 }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no id
              <Skeleton key={i} />
            ))}
      </Box>
    </Box>
  )
}
