import { SuspenseTooltip } from '@genshin-optimizer/common/ui'
import { weaponAsset } from '@genshin-optimizer/gi/assets'
import { getLevelString } from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import { getWeaponStat, weaponHasRefinement } from '@genshin-optimizer/gi/stats'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import {
  WeaponDetails,
  WeaponName,
  weaponStatTexts,
} from '@genshin-optimizer/gi/ui'
import { alpha, Box } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { hairline, numSx, tokens } from '../TeamOptimize/ui'

/** A member's weapon in a row: its picture, its name, level and refinement, and its two stats */
export function WeaponCard({ weapon }: { weapon: ICachedWeapon }) {
  const { t } = useTranslation('page_team')
  const { key, level, ascension, refinement } = weapon
  return (
    <SuspenseTooltip title={<WeaponDetails weapon={weapon} />}>
      <Box
        sx={{
          display: 'flex',
          minHeight: 84,
          borderRadius: tokens.radius.inset,
          overflow: 'hidden',
          bgcolor: tokens.panel,
          border: hairline,
        }}
      >
        <Box
          className={`grad-${getWeaponStat(key).rarity}star`}
          sx={{
            width: 84,
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <Box
            component="img"
            src={weaponAsset(key, ascension >= 2)}
            alt=""
            sx={{ width: 76, height: 76, objectFit: 'contain' }}
          />
        </Box>
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 0.5,
            px: 1.25,
            py: 0.75,
            fontSize: 13,
            ...numSx,
          }}
        >
          <Box
            sx={{
              fontSize: 13.5,
              fontWeight: 650,
              lineHeight: '17px',
              display: '-webkit-box',
              WebkitBoxOrient: 'vertical',
              WebkitLineClamp: 2,
              overflow: 'hidden',
            }}
          >
            <WeaponName weaponKey={key} />
          </Box>
          <Box sx={{ color: 'text.secondary', lineHeight: '17px' }}>
            {t('teamOpt.result.levelShort', 'Lv.')}{' '}
            {getLevelString(level, ascension)}
            {weaponHasRefinement(key) && (
              <Box
                component="span"
                sx={(theme) => ({
                  ml: 0.75,
                  px: 0.75,
                  py: '1px',
                  borderRadius: 0.5,
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'info.light',
                  bgcolor: alpha(theme.palette.info.main, 0.16),
                })}
              >
                R{refinement}
              </Box>
            )}
          </Box>
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              columnGap: 1.5,
              fontWeight: 600,
              '& > *': {
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.5,
              },
            }}
          >
            {weaponStatTexts(weapon).map(({ key, text }) => (
              <span key={key}>
                <StatIcon statKey={key} iconProps={{ sx: { fontSize: 16 } }} />
                {text}
              </span>
            ))}
          </Box>
        </Box>
      </Box>
    </SuspenseTooltip>
  )
}
