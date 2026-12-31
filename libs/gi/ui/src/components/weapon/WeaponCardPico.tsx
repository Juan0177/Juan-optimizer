import { CardThemed } from '@genshin-optimizer/common/ui'
import { weaponAsset } from '@genshin-optimizer/gi/assets'
import { getLevelString as getWeaponLevelString } from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import { useWeapon } from '@genshin-optimizer/gi/db-ui'
import { getWeaponStat, weaponHasRefinement } from '@genshin-optimizer/gi/stats'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { Box, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { weaponStatTexts } from '../gear/weaponStats'
import { WeaponNameTooltip } from './WeaponNameTooltip'

export function WeaponCardPico({ weaponId }: { weaponId: string }) {
  const weapon = useWeapon(weaponId)
  if (!weapon) return null
  return <WeaponCardPicoObj weapon={weapon} />
}

function WeaponCardPicoObj({ weapon }: { weapon: ICachedWeapon }) {
  const { t } = useTranslation('weaponNames_gen', { useSuspense: false })
  const tooltipAddl = (
    <Box>
      {weaponStatTexts(weapon).map(({ key, text }) => (
        <Typography key={key}>
          <StatIcon statKey={key as never} /> {text}
        </Typography>
      ))}
    </Box>
  )

  return (
    <CardThemed
      sx={{
        height: '100%',
        maxWidth: 128,
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Box
        display="flex"
        flexDirection="column"
        alignContent="flex-end"
        className={`grad-${getWeaponStat(weapon.key).rarity}star`}
      >
        <WeaponNameTooltip weaponKey={weapon.key} addlText={tooltipAddl}>
          <Box
            component="img"
            loading="lazy"
            src={weaponAsset(weapon.key, weapon.ascension >= 2)}
            alt={t(weapon.key)}
            maxWidth="100%"
            maxHeight="100%"
            sx={{ mt: 'auto' }}
          />
        </WeaponNameTooltip>
      </Box>
      <Typography
        sx={{
          position: 'absolute',
          fontSize: '0.6875rem',
          lineHeight: 1,
          // readable on any icon
          textShadow:
            '0 0 3px rgba(0, 0, 0, 0.9), 0 1px 2px rgba(0, 0, 0, 0.8)',
          opacity: 0.85,
          pointerEvents: 'none',
          p: 0.25,
        }}
      >
        <strong>{getWeaponLevelString(weapon.level, weapon.ascension)}</strong>
      </Typography>
      {weaponHasRefinement(weapon.key) && (
        <Typography
          sx={{
            position: 'absolute',
            fontSize: '0.6875rem',
            lineHeight: 1,
            // readable on any icon
            textShadow:
              '0 0 3px rgba(0, 0, 0, 0.9), 0 1px 2px rgba(0, 0, 0, 0.8)',
            opacity: 0.85,
            pointerEvents: 'none',
            bottom: 0,
            right: 0,
            p: 0.25,
          }}
        >
          <strong>R{weapon.refinement}</strong>
        </Typography>
      )}
    </CardThemed>
  )
}
