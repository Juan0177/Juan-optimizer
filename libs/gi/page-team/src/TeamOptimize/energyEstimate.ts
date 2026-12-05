import {
  calculateEnergyRecharge,
  energyCalcWeapons,
  energyMethod,
  timedEnergyStatus,
} from '@genshin-optimizer/engine/energy'
import {
  kqmMemberConstellation,
  kqmWeapons,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamOptEnergyCalculator,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'

/**
 * The calculator's ER targets before KQM picks the weapons: Favonius and energy weapon triggers
 * count for a member that may use such a weapon in KQM (the run then counts them per weapon).
 * The members' own equipped weapons play no part: KQM builds use KQM's weapons.
 */
export function kqmEnergyEstimate(
  keys: readonly CharacterKey[],
  settings: TeamOptEnergyCalculator,
  kqm: TeamOptKqm | undefined
) {
  return energyEstimate(keys, settings, kqmEnergyGear(kqm))
}

/** What the calculator knows of the members: their constellations, the weapons each may hold */
export interface EnergyGear {
  constellation: (key: CharacterKey) => number
  weapons: (
    key: CharacterKey
  ) => readonly { key: WeaponKey; refinement: number }[]
}

/** KQM's: its constellations and the weapons its builds may take */
export const kqmEnergyGear = (kqm: TeamOptKqm | undefined): EnergyGear => ({
  constellation: (key) => kqmMemberConstellation(key, kqm),
  weapons: (key) => kqmWeapons(key, kqm),
})

/** The ER targets before the weapons are picked: Favonius and energy weapons as `energyCalcWeapons` assumes them */
export function energyEstimate(
  keys: readonly CharacterKey[],
  settings: TeamOptEnergyCalculator,
  gear: EnergyGear
) {
  const { weapons, refinements } = energyCalcWeapons(
    keys,
    settings,
    gear.weapons
  )
  if (
    settings.opening?.length ||
    (energyMethod(settings) === 'timed' &&
      timedEnergyStatus(keys, settings) === 'ready')
  )
    for (const key of keys) {
      const allowed = gear.weapons(key)
      if (allowed.length !== 1) continue
      weapons[key] = allowed[0].key
      refinements[key] = allowed[0].refinement
    }
  return calculateEnergyRecharge(keys, settings, weapons, refinements)
}
