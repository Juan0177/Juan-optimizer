import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded'
import TuneRoundedIcon from '@mui/icons-material/TuneRounded'
import { alpha, Box, Button, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** A list's filters beyond the ones in its toolbar */
interface ListFilters {
  title: string
  /** How many of them are on */
  active: number
  /** Where this browser remembers whether they are open (not in the database: that is exported) */
  storageKey: string
  children: ReactNode
}

/**
 * The one row above a list: find (search and quick filters), then on the right how many there are
 * and their order. `filters` adds a Filters button, and its panel under the row while open.
 */
export function ListToolbar({
  children,
  shown,
  total,
  onReset,
  end,
  filters,
}: {
  children: ReactNode
  /** How many match, of `total` */
  shown: number
  total: number
  /** Shows the whole list again; only while something narrows it */
  onReset?: () => void
  /** Sort and what to do with all of them */
  end?: ReactNode
  filters?: ListFilters
}) {
  const { t } = useTranslation('ui')
  const panelId = useId()
  const [open, setOpen] = useState(
    () => !!filters && localStorage.getItem(filters.storageKey) === 'true'
  )
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, py: 0.5 }}>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          columnGap: 1.5,
          rowGap: 1,
        }}
      >
        {children}
        {filters && (
          <Button
            variant="outlined"
            color="inherit"
            size="small"
            aria-expanded={open}
            aria-controls={panelId}
            startIcon={<TuneRoundedIcon />}
            onClick={() => {
              localStorage.setItem(filters.storageKey, String(!open))
              setOpen(!open)
            }}
            sx={(theme) => ({
              height: 36,
              px: 1.5,
              ...(open && {
                bgcolor: alpha(theme.palette.text.primary, 0.08),
              }),
            })}
          >
            {filters.title}
            {!!filters.active && (
              <Box
                component="span"
                sx={(theme) => ({
                  ml: 0.75,
                  minWidth: 18,
                  px: 0.5,
                  borderRadius: 9,
                  fontSize: 11.5,
                  fontWeight: 700,
                  lineHeight: '18px',
                  fontVariantNumeric: 'tabular-nums',
                  color: theme.palette.primary.contrastText,
                  bgcolor: 'primary.main',
                })}
              >
                {filters.active}
              </Box>
            )}
          </Button>
        )}
        <Box
          sx={{
            ml: 'auto',
            width: { xs: '100%', sm: 'auto' },
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 1,
            // (the order: always at the row's end)
            '& > :last-child': { ml: 'auto' },
          }}
        >
          {shown !== total && (
            <Typography
              role="status"
              color="text.secondary"
              sx={{ fontSize: '0.875rem', fontVariantNumeric: 'tabular-nums' }}
            >
              {t('shownOfTotal', {
                defaultValue: '{{shown}} of {{total}}',
                shown: shown.toLocaleString(),
                total: total.toLocaleString(),
              })}
            </Typography>
          )}
          {onReset && (
            <Button
              variant="text"
              color="inherit"
              size="small"
              startIcon={<ReplayRoundedIcon />}
              onClick={onReset}
              sx={{ height: 36, color: 'text.secondary' }}
            >
              {t('reset')}
            </Button>
          )}
          {end}
        </Box>
      </Box>
      {filters && open && (
        <Box
          id={panelId}
          sx={(theme) => ({
            p: { xs: 1.5, sm: 2 },
            borderRadius: 1.5,
            bgcolor: 'background.paper',
            boxShadow: `inset 0 0 0 1px ${theme.palette.divider}`,
            '@keyframes filtersIn': { from: { opacity: 0 } },
            animation: 'filtersIn .16s ease-out',
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          })}
        >
          {filters.children}
        </Box>
      )}
    </Box>
  )
}
