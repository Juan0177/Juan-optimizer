import { weaponAsset } from '@genshin-optimizer/gi/assets'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import { getWeaponStat, weaponHasRefinement } from '@genshin-optimizer/gi/stats'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, Box, Typography } from '@mui/material'

/** A weapon's icon, with its refinement (outlined when it is new to the member) */
export function WeaponThumb({
  weapon,
  highlight,
  size = 44,
  showRefinement = true,
}: {
  weapon: ICachedWeapon
  highlight: boolean
  size?: number
  showRefinement?: boolean
}) {
  const { rarity } = getWeaponStat(weapon.key)
  return (
    <Box
      sx={(theme) => ({
        position: 'relative',
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: 1.5,
        overflow: 'hidden',
        boxShadow: `inset 0 0 0 1px ${alpha(giTokens.parchment, 0.12)}`,
        outline: highlight
          ? `2px solid ${alpha(theme.palette.primary.main, 0.8)}`
          : undefined,
        outlineOffset: 1,
      })}
      className={`grad-${rarity}star`}
    >
      <Box
        component="img"
        src={weaponAsset(weapon.key, weapon.ascension >= 2)}
        alt=""
        sx={{ width: '100%', height: '100%', display: 'block' }}
      />
      {showRefinement && weaponHasRefinement(weapon.key) && (
        <Typography
          component="span"
          sx={{
            position: 'absolute',
            right: 2,
            bottom: 0,
            fontSize: '0.625rem',
            fontWeight: 700,
            textShadow:
              '0 0 3px rgba(0, 0, 0, 0.9), 0 1px 2px rgba(0, 0, 0, 0.8)',
          }}
        >
          R{weapon.refinement}
        </Typography>
      )}
    </Box>
  )
}
