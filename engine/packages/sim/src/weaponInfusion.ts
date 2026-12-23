import type { HitElement } from './types'

/**
 * Who infuses a weapon: the party (Bennett's C6, Chongyun, Candace), its own user (Keqing's A1), or
 * its user with an infusion that can't be overridden (Noelle's Burst)
 */
export type InfusionSource = 'party' | 'self' | 'fixed'

/**
 * The element a weapon's infusions leave on it. Those that can be overridden are elements on the
 * weapon, and react there (KQM's library, Weapon Infusion, and its Candace guide): Hydro overtakes
 * Pyro, Pyro melts Cryo away, Cryo freezes a Hydro weapon, which then deals Cryo DMG, and the
 * party's, applied over and over, overtake the user's own. The sheets' `infusionNode` has the same
 * order.
 */
export function weaponElement(
  infusions: readonly { element: HitElement; source: InfusionSource }[],
  own?: HitElement
): HitElement | undefined {
  const party = new Set<HitElement>()
  for (const { element, source } of infusions) {
    if (source === 'fixed') return element
    if (source === 'party') party.add(element)
    else own ??= element
  }
  if (party.has('cryo')) return party.has('pyro') ? 'pyro' : 'cryo'
  if (party.has('hydro')) return own === 'cryo' ? 'cryo' : 'hydro'
  return party.has('pyro') ? 'pyro' : own
}
