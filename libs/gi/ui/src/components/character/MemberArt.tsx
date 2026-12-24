import { characterAsset } from '@genshin-optimizer/gi/assets'
import {
  charCard,
  charIllustration,
  charSplash,
  charSplashFace,
  charSplashSet,
} from '@genshin-optimizer/gi/char-cards'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { Box, type SxProps, type Theme } from '@mui/material'

/**
 * A member's art behind a tile: their namecard, darkened, and their splash art over it, the face
 * (`charSplashFace`, else about the middle of the splash, 30% down) landing at `anchorX`/`anchorY`
 * of the tile. Without a splash yet: their official art or their card's, faded in from the left.
 */
export function MemberArt({
  characterKey,
  zoom,
  anchorX = 0.5,
  anchorY = 0.32,
  byHeight,
  sizes,
  className,
  sx,
}: {
  characterKey: CharacterKey
  /** The splash's width, in tile widths (`byHeight`: in tile heights, for a wide, short tile) */
  zoom: number
  byHeight?: boolean
  /**
   * About how wide the splash is drawn (an image's `sizes`): a tile that draws it small loads its
   * 1024 px copy, not the full 2048 px one
   */
  sizes: string
  anchorX?: number
  anchorY?: number
  className?: string
  sx?: SxProps<Theme>
}) {
  const { gender } = useDBMeta()
  const splash = charSplash(characterKey, gender)
  const illustration = splash
    ? undefined
    : (charIllustration(characterKey) ?? charCard(characterKey, gender))
  const banner = characterAsset(characterKey, 'banner', gender)
  const unit = byHeight ? 'cqh' : 'cqw'
  const [faceX, faceY] = charSplashFace(characterKey, gender) ?? [0.5, 0.3]
  const img = {
    position: 'absolute',
    display: 'block',
    maxWidth: 'none',
    pointerEvents: 'none',
  } as const
  return (
    <Box
      aria-hidden
      className={className}
      sx={[
        {
          position: 'absolute',
          inset: 0,
          overflow: 'hidden',
          containerType: 'size',
          pointerEvents: 'none',
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {banner && (
        <Box
          component="img"
          src={banner}
          alt=""
          loading="lazy"
          decoding="async"
          sx={{
            ...img,
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: 'brightness(0.58) saturate(1.1)',
          }}
        />
      )}
      {splash && (
        <Box
          component="img"
          src={splash}
          srcSet={charSplashSet(characterKey, gender)}
          sizes={sizes}
          alt=""
          loading="lazy"
          decoding="async"
          sx={{
            ...img,
            width: `calc(${zoom} * 100${unit})`,
            // (a box with no height above the clipped edge is never loaded: loading="lazy")
            aspectRatio: '2 / 1',
            left: `calc(${anchorX} * 100cqw - ${zoom * faceX} * 100${unit})`,
            top: `calc(${anchorY} * 100cqh - ${(zoom * faceY) / 2} * 100${unit})`,
          }}
        />
      )}
      {illustration && (
        <Box
          component="img"
          src={illustration}
          alt=""
          loading="lazy"
          decoding="async"
          sx={{
            ...img,
            top: 0,
            right: 0,
            height: '100%',
            // (a tall card: wide enough to show the face, cropped to its upper part)
            width: 'max(55%, 160px)',
            objectFit: 'cover',
            objectPosition: '50% 18%',
            maskImage: 'linear-gradient(90deg, transparent, #000 35%)',
          }}
        />
      )}
    </Box>
  )
}
