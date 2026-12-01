import type { SimHit } from './types'

/**
 * The reactions that trigger Frostbreath ("a Cryo or Hydro-related elemental reaction", kqmsim's
 * list of events): the simulation's reaction marks, crystallize by the element it consumed
 */
const FROSTBREATH_REACTIONS = new Set([
  'melt',
  'vaporize',
  'frozen',
  'shattered',
  'superconduct',
  'cryoSwirl',
  'hydroSwirl',
  'electroCharged',
  'bloom',
  'lunarCharged',
  'lunarBloom',
  'lunarCrystallize',
  'stellarConduct',
  'stellarSwirl',
])

/** A reaction mark (`_reaction`) of the simulation that triggers Frostbreath */
export const isFrostbreathReaction = (h: SimHit) =>
  h.path[0] === '_reaction' &&
  (FROSTBREATH_REACTIONS.has(h.path[1] ?? '') ||
    (h.path[1] === 'crystallize' &&
      (h.element === 'cryo' || h.element === 'hydro')))
