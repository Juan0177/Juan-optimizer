import {
  SnowContext,
  type SnowIntensity,
  snowIntensities,
} from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import AcUnitIcon from '@mui/icons-material/AcUnit'
import CheckBoxIcon from '@mui/icons-material/CheckBox'
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank'
import { Box, Button, ToggleButton, ToggleButtonGroup } from '@mui/material'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'

/** Let it snow, and while it snows, how much (beside it) */
export function SnowToggle() {
  const { snow, setSnow, intensity, setIntensity } = useContext(SnowContext)
  const { t } = useTranslation()
  const names: Record<SnowIntensity, string> = {
    light: t('settings:snowLight', 'Light'),
    medium: t('settings:snowMedium', 'Medium'),
    heavy: t('settings:snowHeavy', 'Heavy'),
  }
  const flake = <AcUnitIcon sx={{ fontSize: 16, color: '#8fc7f2' }} />
  return (
    <Box sx={{ display: 'flex', gap: 1 }}>
      <Button
        role="checkbox"
        aria-checked={snow}
        variant={snow ? 'contained' : 'outlined'}
        color={snow ? 'success' : 'inherit'}
        onClick={() => {
          countUse('snow')
          setSnow(!snow)
        }}
        startIcon={snow ? <CheckBoxIcon /> : <CheckBoxOutlineBlankIcon />}
        sx={{
          flex: '1 1 0',
          minWidth: 0,
          height: 40,
          ...(!snow && { bgcolor: 'contentNormal.main' }),
        }}
      >
        <Box
          component="span"
          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}
        >
          {flake}
          {t('settings:letsnow')}
          {flake}
        </Box>
      </Button>
      {snow && (
        <ToggleButtonGroup
          exclusive
          size="small"
          value={intensity}
          onChange={(_, value: SnowIntensity | null) =>
            value && setIntensity(value)
          }
          aria-label={t('settings:snowIntensity', 'Snow intensity')}
          sx={{
            flex: '0 0 auto',
            height: 40,
            '& .MuiToggleButton-root': { px: 1.5, fontWeight: 600 },
            '@keyframes snowIntensityIn': {
              from: { opacity: 0, transform: 'translateX(-6px)' },
              to: { opacity: 1, transform: 'none' },
            },
            animation:
              'snowIntensityIn .22s cubic-bezier(.2,.8,.2,1) backwards',
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        >
          {snowIntensities.map((value) => (
            <ToggleButton key={value} value={value}>
              {names[value]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}
    </Box>
  )
}
