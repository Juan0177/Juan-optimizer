// juanlab: find the best teams, the constellation a character without a real build plays at
import type { SxProps, Theme } from '@mui/material'
import { Box, ButtonBase, Menu, MenuItem } from '@mui/material'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { numSx, type } from '../ui'
import { allConstellations } from './prefs'

/** Opens the list of C0 to C6; `children`: what it shows of the one chosen */
export function ConstellationButton({
  name,
  own,
  value,
  disabled,
  onChange,
  sx,
  children,
  ...button
}: {
  name: string
  /** Its own, or KQM's when not owned or saved at C0 */
  own: number
  value: number
  disabled?: boolean
  onChange: (constellation: number) => void
  sx?: SxProps<Theme>
  children: ReactNode
  tabIndex?: number
  'data-key'?: string
  'data-part'?: string
}) {
  const { t } = useTranslation('juanlab')
  const [anchor, setAnchor] = useState<HTMLElement>()
  const label = `${t('bestTeams.constellation')}: ${name}`
  return (
    <>
      <ButtonBase
        {...button}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        aria-label={`${label}, C${value}`}
        title={t('bestTeams.constellation')}
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={[{ fontFamily: 'inherit', ...numSx }, ...[sx ?? []].flat()]}
      >
        {children}
      </ButtonBase>
      {anchor && (
        <Menu
          open
          anchorEl={anchor}
          onClose={() => setAnchor(undefined)}
          MenuListProps={{ 'aria-label': label }}
        >
          {allConstellations.map((c) => (
            <MenuItem
              key={c}
              dense
              selected={c === value}
              onClick={() => {
                setAnchor(undefined)
                onChange(c)
              }}
              sx={numSx}
            >
              C{c}
              {c === own && (
                <Box component="span" sx={{ ...type.label, ml: 'auto', pl: 2 }}>
                  {t('bestTeams.ownConstellation')}
                </Box>
              )}
            </MenuItem>
          ))}
        </Menu>
      )}
    </>
  )
}
