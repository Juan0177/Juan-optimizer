import { CardThemed } from '@genshin-optimizer/common/ui'
import { artifactAsset, imgAssets } from '@genshin-optimizer/gi/assets'
import { type ArtifactSlotKey, artMaxLevel } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { Box, Typography } from '@mui/material'
import { ArtifactTooltip } from './ArtifactTooltip'
import { useArtifactAlt } from './ArtifactTrans'

export function ArtifactCardPico({
  artifactObj: art,
  slotKey: key,
  disableTooltip = false,
  hideMaxLevel = false,
  hideMainStat = false,
}: {
  artifactObj: ICachedArtifact | undefined
  slotKey: ArtifactSlotKey
  disableTooltip?: boolean
  /** The level is shown only below its rarity's maximum */
  hideMaxLevel?: boolean
  /** No main stat icon (it is written under the piece instead) */
  hideMainStat?: boolean
}) {
  const alt = useArtifactAlt(art)
  // Blank artifact slot icon
  if (!art)
    return (
      <CardThemed
        sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}
      >
        <Box sx={{ width: '100%', pb: '100%', position: 'relative' }}>
          <Box
            sx={{
              position: 'absolute',
              width: '70%',
              height: '70%',
              left: '50%',
              top: '50%',
              transform: 'translate(-50%, -50%)',
              opacity: 0.7,
            }}
            component="img"
            loading="lazy"
            src={imgAssets.slot[key]}
            alt=""
          />
        </Box>
      </CardThemed>
    )

  // Actual artifact icon + info
  const { mainStatKey, rarity, level } = art

  const card = (
    <CardThemed
      sx={{ display: 'flex', flexDirection: 'column', position: 'relative' }}
    >
      <Box
        component="img"
        loading="lazy"
        className={`grad-${rarity}star`}
        // (a theorycraft build's pieces can be without a set)
        src={
          art.setKey
            ? artifactAsset(art.setKey, art.slotKey)
            : imgAssets.slot[art.slotKey]
        }
        alt={alt}
        maxWidth="100%"
        maxHeight="100%"
        sx={art.setKey ? undefined : { p: '15%' }}
      />
      {!(hideMaxLevel && level >= artMaxLevel[rarity]) && (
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
          <strong>+{level}</strong>
        </Typography>
      )}
      {!hideMainStat && (
        <Typography
          sx={{
            position: 'absolute',
            fontSize: '0.6875rem',
            lineHeight: 1,
            // readable on any icon
            textShadow:
              '0 0 3px rgba(0, 0, 0, 0.9), 0 1px 2px rgba(0, 0, 0, 0.8)',
            pointerEvents: 'none',
            bottom: 0,
            right: 0,
            p: 0.25,
          }}
        >
          <StatIcon statKey={mainStatKey} iconProps={{ fontSize: 'inherit' }} />
        </Typography>
      )}
    </CardThemed>
  )
  return disableTooltip ? (
    card
  ) : (
    <ArtifactTooltip art={art}>{card}</ArtifactTooltip>
  )
}
