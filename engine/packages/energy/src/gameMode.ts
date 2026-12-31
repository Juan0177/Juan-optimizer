import type { TeamOptEnergyCalculator } from '@genshin-optimizer/gi/db'

export const GAME_MODES = ['abyss', 'stygian'] as const
export type GameMode = (typeof GAME_MODES)[number]

/** The ER calculator's enemy particles in the Spiral Abyss (its default) */
export const ABYSS_PARTICLES = 9

/** The game mode an ER calculator counts: a Stygian boss drops no Energy particles */
export const calculatorGameMode = (
  calculator: TeamOptEnergyCalculator | undefined
): GameMode => (calculator?.enemyParticles === 0 ? 'stygian' : 'abyss')

/** A calculator at the game mode's particles: back in the Abyss a number set by hand stays */
export const withGameMode = (
  calculator: TeamOptEnergyCalculator,
  mode: GameMode
): TeamOptEnergyCalculator => ({
  ...calculator,
  enemyParticles:
    mode === 'stygian' ? 0 : calculator.enemyParticles || ABYSS_PARTICLES,
})
