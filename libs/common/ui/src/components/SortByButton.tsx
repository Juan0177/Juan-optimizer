import ArrowDownwardRoundedIcon from '@mui/icons-material/ArrowDownwardRounded'
import SwapVertRoundedIcon from '@mui/icons-material/SwapVertRounded'
import { Button, ButtonGroup, MenuItem, Tooltip } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { DropdownButton } from './DropdownButton'

/** A list's order: by what, and which way (`ui`'s `sortMap` names the keys) */
export function SortByButton<Key extends string>({
  sortKeys,
  value,
  onChange,
  ascending,
  onChangeAsc,
  noDirection,
}: {
  sortKeys: Key[]
  value: Key
  onChange: (value: Key) => void
  ascending: boolean
  onChangeAsc: (value: boolean) => void
  /** The chosen order has no reverse */
  noDirection?: boolean
}) {
  const { t } = useTranslation('ui')
  const direction = ascending ? t('ascending') : t('descending')
  return (
    <ButtonGroup
      size="small"
      variant="outlined"
      color="inherit"
      sx={{ '& .MuiButton-root': { height: 36 } }}
    >
      <DropdownButton
        title={t(`sortMap.${value}`)}
        startIcon={<SwapVertRoundedIcon />}
        aria-label={`${t('sortBy')} ${t(`sortMap.${value}`)}`}
      >
        {sortKeys.map((key) => (
          <MenuItem
            key={key}
            selected={value === key}
            onClick={() => onChange(key)}
          >
            {t(`sortMap.${key}`)}
          </MenuItem>
        ))}
      </DropdownButton>
      {!noDirection && (
        <Tooltip title={direction}>
          <Button
            onClick={() => onChangeAsc(!ascending)}
            aria-label={direction}
            sx={{ minWidth: 36, px: 0 }}
          >
            <ArrowDownwardRoundedIcon
              sx={{
                fontSize: 18,
                transform: ascending ? 'rotate(180deg)' : 'none',
                transition: 'transform .18s ease',
                '@media (prefers-reduced-motion: reduce)': {
                  transition: 'none',
                },
              }}
            />
          </Button>
        </Tooltip>
      )}
    </ButtonGroup>
  )
}
