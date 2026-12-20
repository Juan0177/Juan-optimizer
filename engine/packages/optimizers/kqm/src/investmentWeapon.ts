import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { signatureWeapons } from '@genshin-optimizer/gi/consts'
import type { TeamOptKqm } from '@genshin-optimizer/gi/db'

/** An investment job's weapons pulled in place of signatures */
export interface InvestmentPull {
  /** The 5★ each member's pulls refine instead of its signature (`investmentWeapon`) */
  pullWeapons?: Partial<Record<CharacterKey, WeaponKey>>
}

/** The weapon a member's pulls refine: the one chosen for it, else its signature */
export const investmentWeapon = (
  characterKey: CharacterKey,
  pullWeapons?: Partial<Record<CharacterKey, WeaponKey>>
): WeaponKey | undefined =>
  pullWeapons?.[characterKey] ?? signatureWeapons[characterKey]

/**
 * KQM's settings with the refinements pulled: a member's signature at its refinement, or a member
 * pulling another 5★ (`pullWeapons`) locked to that weapon at its refinement
 */
export function investmentKqm(
  kqm: TeamOptKqm,
  signatures?: Partial<Record<CharacterKey, number>>,
  pullWeapons?: Partial<Record<CharacterKey, WeaponKey>>
): TeamOptKqm {
  if (!signatures) return kqm
  const signature = { ...kqm.signature }
  let lockedWeapons = kqm.lockedWeapons
  for (const [ck, refinement] of Object.entries(signatures) as [
    CharacterKey,
    number,
  ][]) {
    const key = investmentWeapon(ck, pullWeapons)
    if (!key || key === signatureWeapons[ck] || !refinement) {
      signature[ck] = refinement
      continue
    }
    delete signature[ck]
    lockedWeapons = { ...lockedWeapons, [ck]: [{ key, refinement }] }
  }
  return {
    ...kqm,
    signature,
    ...(lockedWeapons && { lockedWeapons }),
  }
}
