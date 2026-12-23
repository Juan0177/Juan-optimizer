/*
 * Artifact set effects the simulation plays from what happens in the rotation (gcsim's
 * internal/artifacts), for the sets the members wear in the build being simulated. Each one turns
 * the set's own conditional on (on the wearer's sheet, as the user would) for the hits it covers.
 * Kits supply Bond of Life, HP-change and shield markers and Nightsoul windows. HP and healing
 * effects that have no model remain user-controlled.
 */

/** The elements a reaction involves (for "a reaction involving its element") */
export const REACTION_ELEMENTS: Record<string, string[]> = {
  vaporize: ['pyro', 'hydro'],
  melt: ['pyro', 'cryo'],
  overloaded: ['pyro', 'electro'],
  superconduct: ['cryo', 'electro'],
  stellarConduct: ['cryo', 'electro'],
  electroCharged: ['electro', 'hydro'],
  lunarCharged: ['electro', 'hydro'],
  frozen: ['cryo', 'hydro'],
  burning: ['pyro', 'dendro'],
  bloom: ['dendro', 'hydro'],
  lunarBloom: ['dendro', 'hydro'],
  quicken: ['dendro', 'electro'],
  aggravate: ['dendro', 'electro'],
  spread: ['dendro', 'electro'],
  hyperbloom: ['dendro', 'electro'],
  burgeon: ['dendro', 'pyro'],
  pyroSwirl: ['anemo', 'pyro'],
  hydroSwirl: ['anemo', 'hydro'],
  electroSwirl: ['anemo', 'electro'],
  cryoSwirl: ['anemo', 'cryo'],
  stellarSwirl: ['anemo', 'cryo'],
  lunarCrystallize: ['geo', 'hydro'],
}
export const SWIRLED = ['pyro', 'hydro', 'electro', 'cryo']
/**
 * Weapons whose Leaf (Sapwood Blade's and Forest Regalia's of Consciousness, Moonpiercer's of
 * Revival) comes from the wielder's Dendro reactions, one per 20 s, its buff for 12 s (gcsim)
 */
export const LEAF_WEAPONS = ['SapwoodBlade', 'ForestRegalia', 'Moonpiercer']
export const LEAF_REACTIONS = [
  'burning',
  'quicken',
  'aggravate',
  'spread',
  'bloom',
  'lunarBloom',
  'hyperbloom',
  'burgeon',
]

/** Heretic's Molten Blade's Gleam of First Light at its most (the sheet's 18 steps above its least) */
export const GLEAM_STATE = '18'

/**
 * Sets whose Starsparks (Epochal Advent) give their conditional while one is held, each with that
 * conditional (one per line: the released build drops the unreleased ones)
 */
export const STARSPARK_SETS: Record<string, string> = {
  LegacyOfTheFirstChronicle: 'undyingRadiance',
}

/**
 * Sets whose 4-piece conditional is on for a while after the wearer's Skill or Burst hits, off the
 * field too: the conditional and its frames (one per line: the released build drops the beta ones)
 */
export const SKILL_BURST_HIT_SETS: Record<string, [string, number]> = {
  PreludeOfTheKingfisherCanopy: ['set4', 600],
}

/** The weapons with Golden Majesty's stacks (kqmsim common/goldenmajesty.go) */
export const GOLDEN_MAJESTY = [
  'TheUnforged',
  'SummitShaper',
  'MemoryOfDust',
  'VortexVanquisher',
] as const
/** Weapons whose conditional ('afterHeal') is on for 8 s after the wielder is healed */
export const HEALED_WEAPONS = ['TidalShadow', 'SongOfStillness']

/** Weapons whose conditional comes from the wielder creating a shield: item, conditional, state */
export const SHIELD_CREATED: [string, string, string][] = [
  ['AngelosHeptades', 'shield', 'on'],
  ['StarcallersWatch', 'shield', 'on'],
]
/**
 * Effects while the wearer is protected by a shield (kqmsim's CharacterIsShielded): item,
 * conditional, state, whether a set (4-piece). Beacon of the Reed Sea's is while it is not.
 */
export const SHIELDED: [string, string, string, boolean?][] = [
  ['TheBell', 'WithShield', 'protected'],
  ['TheUnforged', 'WithShield', 'protected'],
  ['SummitShaper', 'WithShield', 'protected'],
  ['MemoryOfDust', 'WithShield', 'protected'],
  ['VortexVanquisher', 'WithShield', 'protected'],
  ['CalamityOfEshu', 'passive', 'on'],
  ['BeaconOfTheReedSea', 'noShield', 'on'],
  ['RetracingBolide', 'state', 'on', true],
]
