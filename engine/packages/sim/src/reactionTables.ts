import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { InnateAura } from '@genshin-optimizer/gi/db'
import type { SimHit } from './types'

/*
 * Elemental reactions on one enemy, ported from gcsim's reactable (pkg/reactable,
 * internal/template/dendrocore, internal/characters/nilou/bountifulcore.go,
 * pkg/core/player/verdantdew.go; AGPLv3, main as of 2026-11-10; this project is AGPLv3 too).
 *
 * - Auras: durability per element and per contributing member, decaying every frame (gcsim's Tick:
 *   normal decay, Dendro/Quicken faster while burning, Frozen's accelerating decay).
 * - A hit reacts only when it applies its element (elemental, durability > 0, through its ICD), in
 *   gcsim's order per element; what is left of it attaches as an aura if it did not react.
 * - Amplifying (Vaporize, Melt) and additive (Aggravate, Spread) reactions flag the hit itself.
 * - Transformative reactions are hits of their own on the trigger's `reaction` node: Overloaded,
 *   Superconduct, Electro-Charged ticks, Swirl, Shattered, Burning ticks, Bloom (dendro cores: 5 at
 *   most, 5 s), Hyperbloom and Burgeon (an Electro / Pyro hit on the cores), Nilou's Bountiful Cores.
 * - Lunar reactions (when a member enables them): Lunar-Charged (instead of Electro-Charged, a hit
 *   every 2 s while both auras last), Lunar-Bloom (Verdant Dew instead of… alongside the cores, as
 *   gcsim), Lunar-Crystallize (Moondrifts and Moondrift Harmony). Their hits carry `contributors`:
 *   each one's node counts 0.6 / 0.3 / 0.05 / 0.05 of a hit by rank (see `rotationAttacks`).
 * - Stellar reactions (Sandrone, Odette or the Cryo Traveler in the party): Stellar-Conduct (instead
 *   of Superconduct, the Polestar Field and its stacks) and Stellar Swirl (Anemo on Cryo: a hit,
 *   stacks and the vortex's detonation).
 * One enemy, no positions: an Electro or Pyro hit that applies reaches the dendro cores its area
 * covers (`coreReach`), and the party stands in the Polestar Field. Not modelled: crystallize
 * shards (shields), poise.
 */

export type Mod =
  | 'electro'
  | 'pyro'
  | 'cryo'
  | 'hydro'
  | 'burningFuel'
  | 'dendro'
  | 'quicken'
  | 'frozen'
  | 'burning'

export const MODS: Mod[] = [
  'electro',
  'pyro',
  'cryo',
  'hydro',
  'burningFuel',
  'dendro',
  'quicken',
  'frozen',
  'burning',
]

/** The element a mod counts as (gcsim's modifierElement) */
export const MOD_ELEMENT: Record<Mod, string> = {
  electro: 'electro',
  pyro: 'pyro',
  cryo: 'cryo',
  hydro: 'hydro',
  burningFuel: 'dendro',
  dendro: 'dendro',
  quicken: 'quicken',
  frozen: 'frozen',
  burning: 'pyro',
}

export const ZERO = 1e-11

export const FRZ_DELTA = 2.5 / 3600

export const FRZ_DECAY_CAP = 10 / 60

/** Members that turn a reaction into its Lunar or Stellar version (gcsim's enable flags) */
export const reactionEnablers = {
  lunarCharged: ['Ineffa', 'Columbina', 'Flins'] as CharacterKey[],
  lunarBloom: ['Columbina', 'Lauma', 'Nefer'] as CharacterKey[],
  lunarCrystallize: ['Columbina', 'Zibai', 'Linnea'] as CharacterKey[],
  stellarConduct: [
    'Sandrone',
    'Odette',
    'TravelerCryo',
    'Danica',
    'Anastasya',
    'Mitya',
  ] as CharacterKey[],
  stellarSwirl: [
    'Sandrone',
    'Odette',
    'TravelerCryo',
    'Anastasya',
    'Vesna',
  ] as CharacterKey[],
}

/** Polestar stacks a member adds to each Polestar Field record (one entry per line: the
 * released-only build drops unreleased characters' lines). Anastasya's Lament for the Lost: 1
 * (7.3 beta, params[0]; it was 2) */
export const polestarBonus: Partial<Record<CharacterKey, number>> = {
  Anastasya: 1,
}

/** A new (Wandering) Stellar Vortex starts at this stack count, Level 2, once per 1 s (one entry
 * per line, as above). Anastasya's Lament for the Lost (dump: PermanentSkill_2_StarSwirlInitStack,
 * StarSwirlUpgradeCD) */
export const vortexInitStacks: Partial<Record<CharacterKey, number>> = {
  Anastasya: 3,
}

/**
 * Marker hits (no damage) the kits can react to in `onHit`: path ['_reaction', <reaction>], the
 * trigger as `characterKey`, at the reaction's frame. Reactions: vaporize, melt, aggravate, spread,
 * overloaded, superconduct, electroCharged, lunarCharged, frozen, shattered, quicken, burning,
 * bloom, lunarBloom, hyperbloom, burgeon (as the core is hit), crystallize, lunarCrystallize,
 * moondriftHarmony, moondrift, stellarConduct, stellarSwirl, and <element>Swirl (pyroSwirl,
 * hydroSwirl, electroSwirl, cryoSwirl).
 */
export const reactionMark = (reaction: string) => ['_reaction', reaction]

export const REACTION_MARK = reactionMark('lunarCrystallize')

export const HARMONY_MARK = reactionMark('moondriftHarmony')

export const MOONDRIFT_MARK = reactionMark('moondrift')

/** An attack landing on the enemy, as gcsim's AttackEvent (the part reactions read) */
export interface Attack {
  hit: SimHit
  element: string
  dur: number
  reacted: boolean
}

export interface ReactionOptions {
  members: CharacterKey[]
  elements?: Partial<Record<CharacterKey, SimHit['element']>>
  /** Whether Columbina's Lunar Domain is up at a frame (a 33% extra Lunar hit, counted 1.33) */
  domainActive?: (t: number) => boolean
  /** Whether a member has Nilou's Golden Chalice's Bounty (Bountiful Cores) at a frame */
  bountiful?: (characterKey: CharacterKey, t: number) => boolean
  /**
   * Debugging: every hit that applies its element (after its ICD), with the auras before and after
   * (gcsim's "application" log entries)
   */
  trace?: (entry: AuraTrace) => void
  /**
   * The enemy's auras over time, for a timeline: called with the frame and the auras' durability
   * (by aura: pyro, hydro, frozen, quicken…) whenever an aura appears or goes
   */
  watch?: (t: number, auras: Record<string, number>) => void
  /**
   * The enemy can't be frozen (gcsim's FreezeResist 1, its bosses): Hydro and Cryo still react
   * and consume each other, but no Frozen aura comes of it
   */
  freezeImmune?: boolean
  /**
   * The enemy's own element (a Hydro Slime's Hydro): an aura it always has, that never decays and
   * that no reaction uses up, so each hit that applies an element reacts with it
   */
  innateAura?: InnateAura
}

/**
 * An innate aura's durability: more than any hit's, so a reaction with it uses the hit's whole
 * gauge, as on the game's monsters (none of their reactions removes the element)
 */
export const INNATE_DURABILITY = 1e6

export interface AuraTrace {
  t: number
  characterKey: CharacterKey
  label: string
  element: string
  durability: number
  reacted: boolean
  existing: Record<string, number>
  after: Record<string, number>
}
