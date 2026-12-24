import {
  type CharacterKey,
  charKeyToLocGenderedCharKey,
  type GenderKey,
} from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import CloseIcon from '@mui/icons-material/Close'
import { alpha, Box, Button, ButtonBase, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { iconAsset } from '../../util/iconAsset'
import { pickerName } from './CharacterPickerCard'

const positions = [0, 1, 2, 3] as const

export function CharacterPickerTeam({
  team,
  gender,
  onRemove,
  onDone,
  needsMember,
}: {
  team: (CharacterKey | '')[]
  gender: GenderKey
  onRemove: (key: CharacterKey) => void
  onDone: () => void
  /** Done waits for a first pick */
  needsMember?: boolean
}) {
  const { t } = useTranslation(['page_character', 'charNames_gen', 'sheet_gen'])
  const count = team.filter(Boolean).length
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: { xs: 1, sm: 2, md: 3 },
        px: { xs: 1.25, sm: 2 },
        py: { xs: 1, sm: 1.5 },
        borderTop: 1,
        borderColor: 'divider',
        pb: 'max(8px, env(safe-area-inset-bottom))',
      }}
    >
      <Box
        role="status"
        sx={{ display: { xs: 'none', sm: 'block' }, minWidth: 148 }}
      >
        <Typography sx={{ fontWeight: 600, fontSize: 14 }}>
          {t('multiSelect.count', { count })}
        </Typography>
        <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
          {t(count === 4 ? 'multiSelect.full' : 'multiSelect.first')}
        </Typography>
      </Box>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0,1fr))',
          gap: { xs: 0.75, sm: 1 },
          flex: 1,
        }}
      >
        {positions.map((index) => {
          const key = team[index]
          if (!key)
            return (
              <Box
                key={index}
                sx={{
                  height: 44,
                  borderRadius: '10px',
                  border: `1px dashed ${giTokens.hairlineStrong}`,
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 14,
                  color: 'text.secondary',
                }}
              >
                {index + 1}
              </Box>
            )
          const name = t(
            `charNames_gen:${charKeyToLocGenderedCharKey(key, gender)}`
          )
          const ele = getCharEle(key)
          const label = key.startsWith('Traveler')
            ? t(`sheet_gen:element.${ele}`)
            : pickerName(name)
          return (
            <ButtonBase
              key={index}
              aria-label={t('multiSelect.remove', {
                name: label,
                slot: index + 1,
              })}
              onClick={() => onRemove(key)}
              sx={(theme) => ({
                position: 'relative',
                height: 44,
                borderRadius: '10px',
                bgcolor: alpha(theme.palette[ele].main, 0.12),
                gap: 0.75,
                '&:hover': { bgcolor: alpha(theme.palette[ele].main, 0.24) },
                [theme.breakpoints.up(840)]: { justifyContent: 'start', px: 1 },
              })}
            >
              <Box
                component="span"
                sx={{
                  color: 'text.secondary',
                  fontSize: 12,
                  display: 'none',
                  '@media(min-width:1000px)': { display: 'block' },
                }}
              >
                {index + 1}
              </Box>
              <img alt="" src={iconAsset(key, gender)} width={40} height={40} />
              <Typography
                noWrap
                sx={{
                  fontWeight: 600,
                  fontSize: 13,
                  display: 'none',
                  '@media(min-width:840px)': { display: 'block' },
                }}
              >
                {label}
              </Typography>
              <CloseIcon
                sx={(theme) => ({
                  position: 'absolute',
                  top: -3,
                  right: -2,
                  fontSize: 15,
                  p: '1px',
                  borderRadius: '50%',
                  color: 'text.primary',
                  bgcolor: giTokens.panelHover,
                  [theme.breakpoints.up(840)]: {
                    position: 'static',
                    ml: 'auto',
                    bgcolor: 'transparent',
                    fontSize: 18,
                    color: 'text.secondary',
                  },
                })}
              />
            </ButtonBase>
          )
        })}
      </Box>
      <Button
        variant={count ? 'contained' : 'outlined'}
        color="inherit"
        onClick={onDone}
        disabled={needsMember && !count}
        sx={[
          {
            px: { xs: 1.25, sm: 2.5 },
            flexShrink: 0,
            minHeight: 40,
            gap: 0.75,
          },
          !!count && giCtaSx,
        ]}
      >
        {t('multiSelect.done')}
        <Box
          component="span"
          sx={{ display: { sm: 'none' }, fontSize: 12, opacity: 0.75 }}
        >
          {count}/4
        </Box>
      </Button>
    </Box>
  )
}
