import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'

/** The rotation's damaging hits (no markers), in time order */
export const damagingHits = (sim: SimulationResult): SimHit[] =>
  sim.hits.filter(
    (h) =>
      !h.path[0]?.startsWith('_') &&
      h.t >= sim.start &&
      h.t <= sim.start + sim.frames
  )

/** A reaction as the timeline marks it */
export interface HitReaction {
  /** What the legend counts it as: the reaction, a Swirl by its element ('hydroSwirl') */
  key: string
  /** Its colour's key in the theme's palette ('vaporize', 'swirl', 'lunarcharged'…) */
  palette: string
  /** The elements that meet in it, as the legend shows them */
  elements: readonly string[]
  /** The reaction's own damage (Overloaded, a Swirl…), not a hit it amplified (Vaporize, Spread…) */
  own: boolean
}

/** The amplifying and additive reactions' elements (Spread and Aggravate: on Quicken) */
const AMPLIFIED: Record<string, readonly string[]> = {
  vaporize: ['pyro', 'hydro'],
  melt: ['pyro', 'cryo'],
  spread: ['dendro', 'electro'],
  aggravate: ['electro', 'dendro'],
}
/**
 * The reactions that deal damage of their own, by the sim's reaction node. Not Lunar or Stellar
 * reactions: in their teams nearly every hit is one, so their hits keep their own hue instead
 */
const OWN_DAMAGE: Record<string, readonly string[]> = {
  overloaded: ['pyro', 'electro'],
  superconduct: ['cryo', 'electro'],
  electrocharged: ['electro', 'hydro'],
  burning: ['pyro', 'dendro'],
  bloom: ['dendro', 'hydro'],
  hyperbloom: ['electro', 'dendro'],
  burgeon: ['pyro', 'dendro'],
  shattered: ['cryo', 'geo'],
}

/** The reaction a hit is part of: one it amplified, or the reaction's own damage */
export function hitReaction(
  hit: Pick<SimHit, 'path' | 'reaction'>
): HitReaction | undefined {
  if (hit.reaction)
    return {
      key: hit.reaction,
      palette: hit.reaction,
      elements: AMPLIFIED[hit.reaction] ?? [],
      own: false,
    }
  if (hit.path[0] !== 'reaction') return undefined
  const node = hit.path[1] ?? ''
  const swirled = /^([a-z]+)Swirl$/.exec(node)?.[1]
  if (swirled)
    return {
      key: node,
      palette: 'swirl',
      elements: ['anemo', swirled],
      own: true,
    }
  const elements = OWN_DAMAGE[node]
  return elements
    ? { key: node, palette: node, elements, own: true }
    : undefined
}

/**
 * The two elements a reaction's glyph shows: an amplified hit's own element, then the one it met;
 * a reaction's own damage, its pair
 */
export function reactionElements(
  hit: Pick<SimHit, 'element'>,
  reaction: HitReaction
): readonly [string, string] {
  const [a = hit.element, b = a] = reaction.own
    ? reaction.elements
    : [hit.element, ...reaction.elements.filter((e) => e !== hit.element)]
  return [a, b]
}

/** An amplifying reaction's multiplier, by its trigger's element (additive ones: none) */
export function amplifiedBy(hit: Pick<SimHit, 'reaction' | 'element'>) {
  if (hit.reaction === 'vaporize') return hit.element === 'pyro' ? 1.5 : 2
  if (hit.reaction === 'melt') return hit.element === 'pyro' ? 2 : 1.5
  return undefined
}
