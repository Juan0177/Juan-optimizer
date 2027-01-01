import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  TeamOptEnergyCalculator,
  TeamOptEnergyRotationField,
} from '@genshin-optimizer/gi/db'
import { syncEnergyCalculator } from './calculatorSettings'
import type { RotationEnergy } from './rotationEnergy'
import { withRotationEnergy } from './rotationEnergy'

/** The member inputs Automatic ER keeps when set by hand */
const AUTOMATIC_HAND_SET: ReadonlySet<TeamOptEnergyRotationField> = new Set([
  'burstEvery',
  'favoniusProcs',
  'favoniusCatchBy',
])

/**
 * Automatic ER's calculator: every member's inputs as the rotation plays them (`energy`; none: the
 * starting assumptions), nothing set in the calculator kept but the fight's own settings (method,
 * clear time, enemy particles, RNG) and what is set by hand on the team's page: a Burst cadence (its
 * chip) and a Favonius count or catcher (its weapon's card). A pure function of the rotation and
 * those, so it is never out of step.
 */
export function automaticEnergyCalculator(
  keys: readonly CharacterKey[],
  saved: TeamOptEnergyCalculator | undefined,
  rotationTime: number,
  onField: CharacterKey,
  constellations: Partial<Record<CharacterKey, number>> | undefined,
  energy: RotationEnergy | undefined
): TeamOptEnergyCalculator {
  const fight = saved && {
    ...(saved.method && { method: saved.method }),
    rotationTime,
    clearTime: saved.clearTime,
    enemyParticles: saved.enemyParticles,
    rng: saved.rng,
    electroInterval: 0,
    members: {},
  }
  const settings = syncEnergyCalculator(
    keys,
    fight,
    rotationTime,
    onField,
    constellations
  )
  // (set by hand on a Burst chip, a weapon's card or the calculator: kept through every sync)
  for (const key of keys) {
    const own = saved?.members[key]
    const member = settings.members[key]
    const kept = own?.edited?.filter((field) => AUTOMATIC_HAND_SET.has(field))
    if (!member || !own || !kept?.length) continue
    const catcher = own.favoniusCatchBy
    settings.members[key] = {
      ...member,
      ...(kept.includes('burstEvery') && { burstEvery: own.burstEvery }),
      ...(kept.includes('favoniusProcs') && {
        favoniusProcs: own.favoniusProcs,
      }),
      ...(kept.includes('favoniusCatchBy') && {
        favoniusCatchBy: catcher && keys.includes(catcher) ? catcher : key,
      }),
      edited: [...new Set([...(member.edited ?? []), ...kept])],
    }
  }
  return { ...withRotationEnergy(settings, keys, energy), rotationTime }
}
