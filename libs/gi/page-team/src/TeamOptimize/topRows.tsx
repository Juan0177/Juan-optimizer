import { MenuItem, TextField } from '@mui/material'
import { useTranslation } from 'react-i18next'

/** How many options a comparison's picture shows: the best so many, or all */
export type Top = number | 'all'

const TOPS = [10, 15, 20, 25, 30, 40, 50]

/** The choices for so many options; none where the fewest are all of them */
export const topChoices = (count: number): Top[] => {
  const fewer = TOPS.filter((n) => n < count)
  return fewer.length ? [...fewer, 'all'] : []
}

/** The best so many of ranked options, and the 100% after them where it is not among them */
export function topRows<T extends { id: string }>(
  options: readonly T[],
  top: Top,
  base: string | undefined
): T[] {
  if (top === 'all') return [...options]
  return options.filter((o, i) => i < top || o.id === base)
}

/** Picks how many of a comparison's options its picture shows */
export function TopPick({
  count,
  value,
  onChange,
}: {
  /** the options there are */
  count: number
  value: Top
  onChange: (top: Top) => void
}) {
  const { t } = useTranslation('page_team')
  const choices = topChoices(count)
  if (!choices.length) return null
  return (
    <TextField
      select
      size="small"
      label={t('teamOpt.kqm.share.show', 'Show')}
      value={choices.includes(value) ? value : 'all'}
      onChange={(e) => {
        const picked = e.target.value
        onChange(picked === 'all' ? picked : Number(picked))
      }}
      sx={{ flex: '0 0 auto', minWidth: 112 }}
    >
      {choices.map((n) => (
        <MenuItem key={n} value={n}>
          {n === 'all'
            ? t('teamOpt.kqm.share.showAll', {
                defaultValue: 'All ({{n}})',
                n: count,
              })
            : t('teamOpt.kqm.share.showTop', {
                defaultValue: 'Top {{n}}',
                n,
              })}
        </MenuItem>
      ))}
    </TextField>
  )
}
