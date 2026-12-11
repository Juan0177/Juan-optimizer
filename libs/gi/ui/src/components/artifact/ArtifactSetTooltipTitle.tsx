import { artifactAsset } from '@genshin-optimizer/gi/assets'
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { Translate } from '@genshin-optimizer/gi/i18n'
import { getArtSheet } from '@genshin-optimizer/gi/sheets'
import { coreStats } from '@genshin-optimizer/gi/stats'
import { Box, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { ArtifactSetName } from './ArtifactTrans'

/** The set's art and name, then its bonuses (those the pieces do not reach dimmed) */
export function SetToolTipTitle({
  setKey,
  numInSet = 5,
}: {
  setKey: ArtifactSetKey
  numInSet?: number
}) {
  const { t } = useTranslation('sheet')
  const artifactSheet = getArtSheet(setKey)
  const rarity = Math.max(...coreStats.art.data[setKey].rarities)
  return (
    <Box
      sx={{
        width: 320,
        maxWidth: '100%',
        py: 0.5,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
        <Box
          className={`grad-${rarity}star`}
          sx={{
            width: 44,
            height: 44,
            flexShrink: 0,
            borderRadius: 1.5,
            overflow: 'hidden',
          }}
        >
          <Box
            component="img"
            src={artifactAsset(setKey, 'flower')}
            alt=""
            sx={{ width: '100%', height: '100%', display: 'block' }}
          />
        </Box>
        <Typography
          sx={{ fontSize: '0.9375rem', fontWeight: 600, lineHeight: 1.3 }}
        >
          <ArtifactSetName setKey={setKey} />
        </Typography>
      </Box>
      {Object.keys(artifactSheet.setEffects).map((setNum) => (
        <Box
          key={setNum}
          sx={{
            pt: 1.25,
            borderTop: 1,
            borderColor: 'divider',
            opacity: Number.parseInt(setNum) <= numInSet ? 1 : 0.5,
          }}
        >
          <Typography
            sx={{
              fontSize: '0.8125rem',
              fontWeight: 600,
              color: 'success.main',
            }}
          >
            {t(`${setNum}set`)}
          </Typography>
          <Typography
            component="div"
            sx={{
              mt: 0.375,
              fontSize: '0.8125rem',
              lineHeight: 1.55,
              // (the translated text's own Typography would reset it to the body size)
              '& .MuiTypography-root': {
                fontSize: 'inherit',
                lineHeight: 'inherit',
              },
            }}
          >
            <Translate
              ns={`artifact_${setKey}_gen`}
              key18={`setEffects.${setNum}`}
            />
          </Typography>
        </Box>
      ))}
    </Box>
  )
}
