import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { bentoActionTileSx, MemberArt, TILE } from '@genshin-optimizer/gi/ui'
import { alpha, Box } from '@mui/material'
import type { ReactNode } from 'react'

export {
  BENTO_EASE as EASE,
  bentoTileInSx as tileInSx,
  bentoTileSx as tileSx,
  TILE,
} from '@genshin-optimizer/gi/ui'

/**
 * The result as a bento grid: the headline tile, the largest damage beside it in a large tile, the
 * others in a row below (the compact layout: every member's card side by side below the headline)
 */
export function BentoGrid({
  members,
  accents,
  children,
}: {
  members: number
  /** The members' colours: a member's share row and its tile light up together on hover */
  accents?: Partial<Record<CharacterKey, string>>
  children: ReactNode
}) {
  const span = Math.max(4, Math.floor(12 / Math.max(1, members - 1)))
  const compactSpan = Math.max(3, Math.floor(12 / Math.max(1, members)))
  return (
    <Box
      sx={{
        ...(accents && linkedHoverSx(accents)),
        display: 'grid',
        gap: 1.5,
        gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
        '& .bento-hero, & .bento-member, & .bento-full': {
          gridColumn: '1 / -1',
        },
        '@container (min-width: 640px)': {
          '& .bento-support, & .bento-compact': { gridColumn: 'span 6' },
        },
        '@container (min-width: 1040px)': {
          '& .bento-hero': { gridColumn: 'span 5' },
          '& .bento-carry': { gridColumn: 'span 7' },
          '& .bento-support': { gridColumn: `span ${span}` },
          // (the simple view: its summary and its sheet across the row)
          '& .bento-full': { gridColumn: '1 / -1' },
          '& .bento-compact': { gridColumn: `span ${compactSpan}` },
        },
      }}
    >
      {children}
    </Box>
  )
}

/**
 * A member's share row (`data-share`) and its tile (`data-member`) lit together: hovering either
 * rims the tile in the member's colour and brightens the row
 */
function linkedHoverSx(accents: Partial<Record<CharacterKey, string>>) {
  const rules: Record<string, object> = {}
  for (const [ck, color] of Object.entries(accents)) {
    if (!color) continue
    rules[`&:has([data-share="${ck}"]:hover) [data-member="${ck}"]`] = {
      borderColor: alpha(color, 0.6),
      boxShadow: `0 0 0 1px ${alpha(color, 0.45)}, 0 20px 44px -24px ${alpha(color, 0.7)}`,
    }
    rules[`&:has([data-member="${ck}"]:hover) [data-share="${ck}"]`] = {
      color: 'text.primary',
      '& .share-bar': { filter: 'brightness(1.35) saturate(1.2)' },
    }
  }
  return { '@media (hover: hover) and (pointer: fine)': rules }
}

/** A member's tile: its surface, a lift and the art drifting on hover, its ring when selected */
export const memberTileSx = bentoActionTileSx

/** How tall a tile's art strip is: the large tile's when narrow, the others' always */
export const tileStrip = (variant: 'carry' | 'support' | 'compact') =>
  variant === 'carry' ? 200 : variant === 'support' ? 108 : 0

/**
 * A member tile's art and the scrim that keeps its text readable: behind the whole large tile
 * beside its text (a strip atop it when narrow), a strip atop the others
 */
export function TileArt({
  characterKey,
  variant,
}: {
  characterKey: CharacterKey
  variant: 'carry' | 'support'
}) {
  const carry = variant === 'carry'
  const strip = tileStrip(variant)
  const fadeDown = `linear-gradient(180deg, ${alpha(TILE, 0.15)} 0%, ${alpha(TILE, 0.45)} 55%, ${TILE} 100%)`
  return (
    <>
      <MemberArt
        characterKey={characterKey}
        zoom={carry ? 1.25 : 1.05}
        anchorX={carry ? 0.72 : 0.6}
        anchorY={carry ? 0.4 : 0.44}
        sizes={
          carry
            ? '(max-width: 700px) 460px, 960px'
            : '(max-width: 700px) 380px, 480px'
        }
        className="member-art"
        sx={
          carry
            ? {
                bottom: 'auto',
                height: strip,
                '@container (min-width: 600px)': { bottom: 0, height: 'auto' },
              }
            : { bottom: 'auto', height: strip }
        }
      />
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: strip,
          pointerEvents: 'none',
          background: carry
            ? fadeDown
            : `linear-gradient(180deg, transparent 45%, ${TILE} 100%), linear-gradient(90deg, ${alpha(TILE, 0.96)} 0%, ${alpha(TILE, 0.5)} 34%, ${alpha(TILE, 0.12)} 52%, ${alpha(TILE, 0.62)} 72%, ${alpha(TILE, 0.96)} 100%)`,
          ...(carry && {
            '@container (min-width: 600px)': {
              height: 'auto',
              bottom: 0,
              // (solid behind the text, the art from past it)
              background: `linear-gradient(90deg, ${TILE} 0%, ${alpha(TILE, 0.92)} 46%, ${alpha(TILE, 0.55)} 58%, ${alpha(TILE, 0.1)} 76%, ${alpha(TILE, 0)} 100%)`,
            },
          }),
        }}
      />
    </>
  )
}
