import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import type { SxProps, Theme } from '@mui/material'
import { IconButton, InputAdornment, TextField } from '@mui/material'
import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * Whether a search box may take the focus by itself: not on a phone, where its keyboard would cover
 * the list, or not come up at all when the box is tapped later. (Some phones say that they can
 * hover: the pointer tells)
 */
export const takesFocus = () =>
  !window.matchMedia?.('(pointer: coarse)').matches

/** The search box of a list, with its ✕ once something is typed */
export function SearchField({
  value,
  onChange,
  label,
  autoFocus = false,
  sx,
}: {
  value: string
  onChange: (value: string) => void
  /** What it searches: its placeholder, and read out */
  label: string
  /** Not on a phone (`takesFocus`) */
  autoFocus?: boolean
  sx?: SxProps<Theme>
}) {
  const { t } = useTranslation('ui')
  const input = useRef<HTMLInputElement>(null)
  const focused = useRef(autoFocus)
  // (a page drawn ahead: once it is shown)
  useLayoutEffect(() => {
    if (focused.current && takesFocus()) input.current?.focus()
  }, [])
  const clear = () => {
    onChange('')
    input.current?.focus()
  }
  return (
    <TextField
      size="small"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !value) return
        e.stopPropagation()
        clear()
      }}
      placeholder={label}
      inputRef={input}
      inputProps={{ 'aria-label': label, autoComplete: 'off' }}
      InputProps={{
        startAdornment: (
          <InputAdornment position="start">
            <SearchRoundedIcon sx={{ fontSize: 19 }} />
          </InputAdornment>
        ),
        endAdornment: value ? (
          <InputAdornment position="end">
            <IconButton
              size="small"
              edge="end"
              onClick={clear}
              aria-label={t('clearSearch', 'Clear search')}
            >
              <CloseRoundedIcon sx={{ fontSize: 17 }} />
            </IconButton>
          </InputAdornment>
        ) : undefined,
      }}
      sx={[
        {
          width: { xs: '100%', sm: 240 },
          '& .MuiInputBase-root': { height: 36, fontSize: '0.875rem' },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    />
  )
}
