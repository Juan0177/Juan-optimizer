import type { SimHit } from '@genshin-optimizer/engine/sim'
import { alpha, Box } from '@mui/material'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { AURA_NAME } from './auras'
import type { AuraKey, HitReaction } from './timelineModel'
import { amplifiedBy, hitReaction } from './timelineModel'
import { numSx, tokens } from './ui'

const NAMES: Record<string, string> = {
  vaporize: 'Vaporize',
  melt: 'Melt',
  spread: 'Spread',
  aggravate: 'Aggravate',
  overloaded: 'Overloaded',
  superconduct: 'Superconduct',
  electrocharged: 'Electro-Charged',
  lunarcharged: 'Lunar-Charged',
  burning: 'Burning',
  bloom: 'Bloom',
  hyperbloom: 'Hyperbloom',
  burgeon: 'Burgeon',
  lunarbloom: 'Lunar-Bloom',
  shattered: 'Shattered',
  lunarcrystallize: 'Lunar-Crystallize',
  stellarswirl: 'Stellar Swirl',
  stellarconduct: 'Stellar Conduct',
}
const ELEMENT_NAMES: Record<string, string> = {
  ...AURA_NAME,
  anemo: 'Anemo',
  geo: 'Geo',
}

/** A reaction's name ("Vaporize", a Swirl by the element it swirled: "Swirl · Hydro") */
export function reactionName(t: TFunction, reaction: HitReaction) {
  if (reaction.palette === 'swirl') {
    const element = reaction.elements[1] ?? ''
    return t('teamOpt.timeline.reaction.swirlOf', {
      defaultValue: 'Swirl · {{element}}',
      element: t(
        `teamOpt.timeline.aura.${element as AuraKey}`,
        ELEMENT_NAMES[element] ?? element
      ),
    })
  }
  return t(
    `teamOpt.timeline.reaction.${reaction.key}`,
    NAMES[reaction.key] ?? reaction.key
  )
}

/**
 * A reaction's glyph: the two elements that met, side by side in a disc, ringed in the reaction's
 * colour (the detailed view's mark for a reaction)
 */
export const glyphSx = (
  left: string,
  right: string,
  ring: string,
  size = 9,
  ringWidth = 1.5
) => ({
  width: size,
  height: size,
  borderRadius: '50%',
  flexShrink: 0,
  background: `linear-gradient(90deg, ${left} 0 50%, ${right} 50%)`,
  boxShadow: `0 0 0 ${ringWidth}px ${ring}`,
})

/** An element's colour, from the theme's palette */
export const elementColor = (palette: unknown, element: string) =>
  (palette as Record<string, { main?: string } | undefined>)[element]?.main ??
  '#999'

/**
 * A reaction's swatch, as the lanes mark it: a bead ringed in its colour (a hit it amplified), or
 * its caret (its own damage)
 */
export const markSwatchSx = (
  palette: unknown,
  reaction: Pick<HitReaction, 'own' | 'elements'>,
  color: string
) =>
  reaction.own
    ? {
        width: 7,
        height: 6,
        flexShrink: 0,
        bgcolor: color,
        clipPath: 'polygon(50% 0, 100% 100%, 0 100%)',
      }
    : {
        width: 6,
        height: 6,
        borderRadius: '50%',
        flexShrink: 0,
        bgcolor: elementColor(palette, reaction.elements[0] ?? ''),
        boxShadow: `0 0 0 1.5px ${color}`,
        mx: 0.25,
      }

/** A reaction's colour, from the theme's palette */
export const reactionColor = (
  palette: unknown,
  reaction: Pick<HitReaction, 'palette'>
) =>
  (palette as Record<string, { main?: string } | undefined>)[reaction.palette]
    ?.main

/** The reaction a hit amplified, after its name ("Vaporize ×1.5"); none for other hits */
export function ReactionTag({
  hit,
}: {
  hit: Pick<SimHit, 'path' | 'reaction' | 'tag' | 'element'>
}) {
  const { t } = useTranslation('page_team')
  const reaction = hitReaction(hit)
  if (!reaction || !hit.reaction) return null
  const by = amplifiedBy(hit)
  return (
    <Box
      component="span"
      sx={(theme) => {
        const color =
          reactionColor(theme.palette, reaction) ?? theme.palette.text.primary
        return {
          flexShrink: 0,
          fontSize: 11.5,
          fontWeight: 650,
          lineHeight: '18px',
          px: 0.6,
          borderRadius: tokens.radius.control,
          color,
          border: `1px solid ${alpha(color, 0.5)}`,
          whiteSpace: 'nowrap',
          ...numSx,
        }
      }}
    >
      {reactionName(t, reaction)}
      {by ? ` ×${by}` : ''}
    </Box>
  )
}
