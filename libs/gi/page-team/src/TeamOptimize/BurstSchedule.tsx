import type { BurstSchedule } from '@genshin-optimizer/engine/optimizers/rotation'
import { characterAsset } from '@genshin-optimizer/gi/assets'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, Box } from '@mui/material'
import { visuallyHidden } from '@mui/utils'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import type { PlanBurst } from './burstPlanView'
import { MemberAvatar } from './MemberAvatar'
import { ease, reducedMotion } from './motion'
import { mono } from './RotationInline'
import { laneColor } from './RotationTimeline'
import { numSx } from './ui'

/** Rotations a schedule shows: enough for every 2nd and every 3rd to come round */
export const SHOWN_ROTATIONS = 6

/** A Burst's icon on its element's colour */
function BurstIcon({
  characterKey,
  isUsed,
}: {
  characterKey: CharacterKey
  isUsed: boolean
}) {
  const { gender } = useDBMeta()
  return (
    <Box
      component="span"
      aria-hidden
      style={{
        opacity: isUsed ? 1 : 0,
        transform: isUsed ? 'none' : 'scale(.6)',
      }}
      sx={(theme) => {
        const color = laneColor(theme, characterKey)
        return {
          gridArea: '1 / 1',
          width: 26,
          height: 26,
          borderRadius: '50%',
          display: 'grid',
          placeItems: 'center',
          bgcolor: alpha(color, 0.2),
          boxShadow: `inset 0 0 0 1px ${alpha(color, 0.5)}`,
          transition: `opacity .18s, transform .24s ${ease.spring}`,
          [reducedMotion]: { transition: 'none' },
        }
      }}
    >
      <Box
        component="img"
        src={characterAsset(characterKey, 'burst', gender)}
        alt=""
        sx={{ width: 21, height: 21, display: 'block' }}
      />
    </Box>
  )
}

/** In which of the fight's first rotations each member uses their Burst, and what they play else */
export const BurstScheduleView = memo(function BurstScheduleView({
  bursts,
  schedule,
}: {
  bursts: readonly PlanBurst[]
  schedule: BurstSchedule
}) {
  const { t } = useTranslation('page_team')
  const rotations = Array.from({ length: SHOWN_ROTATIONS }, (_, i) => i + 1)
  const row = {
    display: 'grid',
    gridTemplateColumns: `26px repeat(${SHOWN_ROTATIONS}, minmax(0, 1fr))`,
    columnGap: 0.5,
    alignItems: 'center',
  } as const
  return (
    <Box
      role="table"
      aria-label={t('teamOpt.bursts.schedule', 'Bursts by rotation')}
      sx={{ display: 'grid', rowGap: 0.25 }}
    >
      <Box role="row" sx={{ ...row, minHeight: 20 }}>
        <Box role="columnheader">
          <Box component="span" sx={visuallyHidden}>
            {t('teamOpt.bursts.rotation', 'Rotation')}
          </Box>
        </Box>
        {rotations.map((n) => (
          <Box
            key={n}
            role="columnheader"
            sx={{
              ...numSx,
              fontSize: 11.5,
              fontWeight: 600,
              textAlign: 'center',
              color: 'text.secondary',
            }}
          >
            {n}
          </Box>
        ))}
      </Box>
      {bursts.map(({ characterKey, name, instead }) => (
        <Box
          key={characterKey}
          role="row"
          aria-label={name}
          sx={{ ...row, minHeight: 32 }}
        >
          <Box
            role="rowheader"
            aria-label={name}
            title={name}
            sx={{ display: 'grid' }}
          >
            <MemberAvatar characterKey={characterKey} size={24} />
          </Box>
          {rotations.map((n) => {
            const isUsed = !!schedule[characterKey]?.[n - 1]
            return (
              <Box
                key={n}
                role="cell"
                aria-label={
                  isUsed
                    ? t('teamOpt.bursts.uses', 'Burst')
                    : instead || t('teamOpt.bursts.noBurst', 'No Burst')
                }
                title={isUsed ? undefined : instead || undefined}
                sx={{
                  display: 'grid',
                  placeItems: 'center',
                  minWidth: 0,
                  height: 28,
                }}
              >
                <BurstIcon characterKey={characterKey} isUsed={isUsed} />
                {!isUsed && (
                  <Box
                    component="span"
                    aria-hidden
                    sx={{
                      gridArea: '1 / 1',
                      maxWidth: '100%',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      fontFamily: mono,
                      fontSize: 11,
                      color: 'text.secondary',
                      ...(!instead && {
                        width: 5,
                        height: 5,
                        borderRadius: '50%',
                        bgcolor: alpha(giTokens.parchment, 0.22),
                      }),
                    }}
                  >
                    {instead}
                  </Box>
                )}
              </Box>
            )
          })}
        </Box>
      ))}
    </Box>
  )
})

/** How often a Burst comes round, as six rotations in small: lit where it is used */
export function CadenceDots({ cadence }: { cadence: number }) {
  return (
    <Box
      component="span"
      aria-hidden
      sx={{ display: 'inline-flex', gap: '3px', height: 5 }}
    >
      {Array.from({ length: SHOWN_ROTATIONS }, (_, i) => (
        <Box
          key={i}
          component="span"
          sx={{
            width: 5,
            height: 5,
            borderRadius: '50%',
            bgcolor: alpha(
              giTokens.parchment,
              cadence > 0 && i % cadence === 0 ? 0.8 : 0.16
            ),
          }}
        />
      ))}
    </Box>
  )
}
