import type {
  CharacterKey,
  CharacterSheetKey,
  ElementKey,
  NonTravelerCharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import { coreStats } from './data'

export type { CoreStats } from './derive'
export { coreStats }

/** Same as `getCharStat(ck).weaponType`, using only the small core stats. */
export function getCharWeaponType(ck: CharacterKey) {
  return coreStats.char.data[charKeyToLocCharKey(ck)].weaponType
}

/** Character's element, using only the small core stats. */
export function getCharEle(ck: CharacterSheetKey | CharacterKey): ElementKey {
  if (ck.startsWith('TravelerAnemo')) return 'anemo'
  else if (ck.startsWith('TravelerGeo')) return 'geo'
  else if (ck.startsWith('TravelerElectro')) return 'electro'
  else if (ck.startsWith('TravelerDendro')) return 'dendro'
  else if (ck.startsWith('TravelerHydro')) return 'hydro'
  else if (ck.startsWith('TravelerPyro')) return 'pyro'
  else if (ck.startsWith('TravelerCryo')) return 'cryo'
  else return coreStats.char.data[ck as NonTravelerCharacterKey].ele!
}

export function weaponHasRefinement(weaponKey: WeaponKey) {
  return coreStats.weapon.data[weaponKey].rarity > 2
}
