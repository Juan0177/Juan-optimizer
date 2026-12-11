import { ImgIcon } from '@genshin-optimizer/common/ui'
import {
  artifactAsset,
  imgAssets,
  weaponAsset,
} from '@genshin-optimizer/gi/assets'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
  ElementKey,
  WeaponKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import { ElementIcon, SlotIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { MemberArt } from '@genshin-optimizer/gi/ui'
import { alpha, Box } from '@mui/material'

export function CharacterArt({ characterKey }: { characterKey: CharacterKey }) {
  return (
    <MemberArt
      characterKey={characterKey}
      zoom={2.6}
      byHeight
      anchorX={0.76}
      anchorY={0.44}
      sizes="460px"
      className="member-art"
    />
  )
}

export function ArtifactTileArt({ setKey }: { setKey: ArtifactSetKey }) {
  return <ItemArt src={artifactAsset(setKey, 'flower')} />
}

export function WeaponTileArt({ weaponKey }: { weaponKey: WeaponKey }) {
  return <ItemArt src={weaponAsset(weaponKey)} />
}

export function WeaponTypeIcon({ weaponType }: { weaponType: WeaponTypeKey }) {
  return <ImgIcon src={imgAssets.weaponTypes[weaponType]} />
}

export function HomeElementIcon({ ele }: { ele: ElementKey }) {
  return <ElementIcon ele={ele} />
}

export function HomeSlotIcon({ slotKey }: { slotKey: ArtifactSlotKey }) {
  return <SlotIcon slotKey={slotKey} />
}

/** A weapon's or artifact's picture, large on the tile's right */
function ItemArt({ src }: { src: string }) {
  return (
    <Box
      aria-hidden
      className="member-art"
      sx={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        background: `radial-gradient(60% 90% at 80% 50%, ${alpha(giTokens.parchment, 0.06)}, transparent 70%)`,
      }}
    >
      <Box
        component="img"
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        sx={{
          position: 'absolute',
          right: '4%',
          top: '50%',
          height: '125%',
          width: 'auto',
          maxWidth: 'none',
          translate: '0 -50%',
          filter: 'drop-shadow(0 12px 24px rgba(0, 0, 0, .5))',
        }}
      />
    </Box>
  )
}
