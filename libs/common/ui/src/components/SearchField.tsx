import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import type { SxProps, Theme } from '@mui/material'
import { IconButton, InputAdornment, TextField } from '@mui/material'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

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
  /** With a mouse only: on a phone it would open the keyboard */
  autoFocus?: boolean
  sx?: SxProps<Theme>
}) {
  const { t } = useTranslation('ui')
  const input = useRef<HTMLInputElement>(null)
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
      autoFocus={autoFocus && !!window.matchMedia?.('(hover: hover)').matches}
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
