import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ParticleTravel } from './simulationTypes'

/** gcsim's ParticleDelay, a rule of thumb: in the game it changes with distance and ping */
const PARTICLE_DELAY = 100

/** Frames from the hit that makes a member's particles to their arrival (`travel`: as set) */
export const particleDelay = (key: CharacterKey, travel?: ParticleTravel) =>
  travel?.[key] ?? (key === 'Bennett' ? 80 : PARTICLE_DELAY)

/** The same for Electro Resonance's particle, by the member that triggers the reaction */
export const resonanceDelay = (
  trigger: CharacterKey,
  travel?: ParticleTravel
) => travel?.[trigger] ?? PARTICLE_DELAY

/** The reactions that make Electro resonance's particle (gcsim's, every 5 s at most) */
export const ELECTRO_RESONANCE_REACTIONS = [
  'overloaded',
  'superconduct',
  'stellarConduct',
  'electroCharged',
  'lunarCharged',
  'quicken',
  'aggravate',
  'hyperbloom',
]

/**
 * The turrets whose kits mark the particles they make (`turretParticles`, kqmsim's particle
 * callbacks): counted as made in the rotation (one entry per line)
 */
export const TURRET_MARKED = new Set<CharacterKey>([
  'Albedo',
  'Chiori',
  'Columbina',
  'Dehya',
  'Emilie',
  'Fischl',
  'Furina',
  'Ineffa',
  'KukiShinobu',
  'Lauma',
  'Layla',
  'Linnea',
  'Nahida',
  'Qiqi',
  'RaidenShogun',
  'SangonomiyaKokomi',
  'Vodyanitsa',
  'Xiangling',
  'YaeMiko',
  'Yaoyao',
  'Zhongli',
])

/**
 * Kits whose particles drop from their own hits while a Skill's state lasts, once per cooldown
 * (game files' drops), marked as a turret's are (`hitParticles`): counted as the rotation made
 * them; a typed Skill use counts its sheet option, caught as a Skill's (one entry per line)
 */
export const HIT_MARKED = new Set<CharacterKey>([
  'Clorinde',
  'Ganyu',
  'HuTao',
  'KamisatoAyato',
  'Keqing',
  'Lohen',
  'Tartaglia',
  'Wanderer',
  'Yoimiya',
  'Zibai',
])

/** Kits that mark the particles they make, a turret's or their hits' (`turretParticles`) */
export const particlesMarked = (key: CharacterKey) =>
  TURRET_MARKED.has(key) || HIT_MARKED.has(key)

/**
 * Kits that mark every particle drop they make (`particleMarker`): 0 markers in the rotation
 * means 0 particle-generating uses (do not fall back to Skill cooldown starts when e.g. Faruzan
 * casts E without firing a Hurricane Arrow and has no C6 triggers, or a 0-Energy opening ends
 * before Amber's Baron Bunny or Mona's phantom explodes)
 */
export const PARTICLE_MARKED = new Set<CharacterKey>([
  'Alhaitham',
  'Amber',
  'Chevreuse',
  'Cyno',
  'Danica',
  'Durin',
  'Faruzan',
  'Flins',
  'Freminet',
  'Gaming',
  'Jahoda',
  'Keqing',
  'Kirara',
  'Mavuika',
  'Mona',
  'Pingmo',
  'Sandrone',
  'Skirk',
  'TravelerPyro',
  'Varesa',
  'Wanderer',
  'Wriothesley',
  'Xianyun',
  'Xilonen',
])
