import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptEnergyCalculator } from '@genshin-optimizer/gi/db'

/**
 * Energy that grows with its giver's Energy Recharge (`TeamOptEnergyMember.scaledEnergy`): at ER
 * (1 = 100%), the base amount times `flat + perER × ER`
 */
export const SCALED_ENERGY: Partial<
  Record<CharacterKey, { flat: number; perER: number }>
> = {
  // A4: 0.6% more Musou Isshin restoration per 1% ER above 100%
  RaidenShogun: { flat: 0.4, perER: 0.6 },
  // A4: 1.2 Energy for every 100% ER
  KujouSara: { flat: 0, perER: 1 },
}

/** gcsim's ParticleDelay: frames from the hit that makes a Skill's particles to their arrival */
export const particleDelay = (key: CharacterKey) =>
  key === 'Bennett' ? 80 : 100

/**
 * Seconds into the fight from which the enemy drop rate counts: kqmsim's first drop comes one
 * interval in, so its expected drops by t are t / interval − ½ (the rate from half an interval)
 */
export const enemyDropStart = ({
  clearTime,
  enemyParticles,
}: Pick<TeamOptEnergyCalculator, 'clearTime' | 'enemyParticles'>) =>
  enemyParticles > 0 ? clearTime / enemyParticles / 2 : 0
