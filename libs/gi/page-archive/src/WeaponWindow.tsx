import {
  ImgIcon,
  SolidToggleButtonGroup,
  StarsDisplay,
} from '@genshin-optimizer/common/ui'
import { imgAssets, weaponAsset } from '@genshin-optimizer/gi/assets'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { allRefinementKeys } from '@genshin-optimizer/gi/consts'
import { getWeaponStat, weaponHasRefinement } from '@genshin-optimizer/gi/stats'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  WeaponDesc,
  WeaponName,
  WeaponPassiveDesc,
  WeaponPassiveName,
  weaponAtMax,
  weaponStatTexts,
} from '@genshin-optimizer/gi/ui'
import { Box, Skeleton, ToggleButton, Typography } from '@mui/material'
import { Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArchiveWindow, Labelled } from './ArchiveWindow'

/** A weapon of the game: its stats at the highest level, its passive at each refinement, its story */
export function WeaponWindow({
  weaponKey,
  onClose,
}: {
  weaponKey: WeaponKey | undefined
  onClose: () => void
}) {
  const { t } = useTranslation(['page_weapon', 'page_team'])
  return (
    <ArchiveWindow
      shown={weaponKey}
      onClose={onClose}
      maxWidth="sm"
      picture={(key) => ({
        src: weaponAsset(key, true),
        rarity: getWeaponStat(key).rarity,
      })}
      name={(key) => <WeaponName weaponKey={key} />}
      detail={(key) => {
        const { rarity, weaponType } = getWeaponStat(key)
        return (
          <>
            <Box
              component="span"
              sx={{ display: 'inline-flex', fontSize: 15, lineHeight: 1 }}
            >
              <StarsDisplay stars={rarity} colored inline />
            </Box>
            <Labelled
              icon={
                <ImgIcon src={imgAssets.weaponTypes[weaponType]} size={1.3} />
              }
            >
              <span>
                {t(`page_weapon:weaponType.${weaponType}`)} ·{' '}
                {t('page_team:gear.level', {
                  defaultValue: 'Lv. {{level}}',
                  level: weaponAtMax(key).level,
                })}
              </span>
            </Labelled>
          </>
        )
      }}
    >
      {(key) => (
        <Suspense
          fallback={<Skeleton variant="rounded" height={260} sx={{ mt: 2 }} />}
        >
          <About key={key} weaponKey={key} />
        </Suspense>
      )}
    </ArchiveWindow>
  )
}

function About({ weaponKey }: { weaponKey: WeaponKey }) {
  const { t } = useTranslation(['ui', 'statKey_gen'])
  const [refinement, setRefinement] = useState(1)
  return (
    <>
      <Box
        component="dl"
        sx={{
          m: 0,
          mt: 2,
          display: 'grid',
          gridAutoFlow: 'column',
          gridAutoColumns: 'minmax(0, 1fr)',
          gap: 1,
        }}
      >
        {weaponStatTexts(weaponAtMax(weaponKey)).map(({ key, text }) => (
          <Box
            key={key}
            sx={{
              px: 1.5,
              py: 1,
              borderRadius: 1,
              bgcolor: giTokens.panelDark,
            }}
          >
            <Box
              component="dt"
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.625,
                fontSize: 13,
                color: 'text.secondary',
              }}
            >
              <StatIcon statKey={key} iconProps={{ sx: { fontSize: 15 } }} />
              {t(`statKey_gen:${key}`)}
            </Box>
            <Box
              component="dd"
              sx={{
                m: 0,
                fontSize: 18,
                fontWeight: 650,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {text}
            </Box>
          </Box>
        ))}
      </Box>
      {weaponHasRefinement(weaponKey) && (
        <Box sx={{ mt: 2 }}>
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              columnGap: 2,
              rowGap: 1,
            }}
          >
            <Typography component="h3" sx={{ fontSize: 15, fontWeight: 650 }}>
              <WeaponPassiveName weaponKey={weaponKey} />
            </Typography>
            <SolidToggleButtonGroup
              quiet
              exclusive
              size="small"
              value={refinement}
              onChange={(_, value: number | null) =>
                value && setRefinement(value)
              }
              aria-label={t('archive.refinement', 'Refinement')}
            >
              {allRefinementKeys.map((r) => (
                <ToggleButton key={r} value={r}>
                  R{r}
                </ToggleButton>
              ))}
            </SolidToggleButtonGroup>
          </Box>
          <Typography component="div" sx={{ mt: 1, ...textSx }}>
            <WeaponPassiveDesc
              weaponKey={weaponKey}
              refineIndex={refinement - 1}
            />
          </Typography>
        </Box>
      )}
      <Typography
        component="div"
        sx={{
          mt: 2,
          pt: 1.5,
          borderTop: 1,
          borderColor: 'divider',
          color: 'text.secondary',
          ...textSx,
          fontSize: 13,
        }}
      >
        <WeaponDesc weaponKey={weaponKey} />
      </Typography>
    </>
  )
}

const textSx = {
  fontSize: 14,
  lineHeight: 1.6,
  // (the translated text's own Typography would reset it to the body size)
  '& .MuiTypography-root': { fontSize: 'inherit', lineHeight: 'inherit' },
}
