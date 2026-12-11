import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import * as allStat_gen from './allStat_gen.json'
import type { AllStats, CharacterDataGen } from './types'

const allStats = allStat_gen as AllStats

export { allStats }

// Omit the ele, should use getCharEle to get char element.
export function getCharStat(ck: CharacterKey): Omit<CharacterDataGen, 'ele'> {
  const locCharKey = charKeyToLocCharKey(ck)
  return allStats.char.data[locCharKey]
}

export function isCharMelee(ck: CharacterKey) {
  const charStat = getCharStat(ck)
  const weaponTypeKey = charStat.weaponType
  return (
    weaponTypeKey === 'sword' ||
    weaponTypeKey === 'polearm' ||
    weaponTypeKey === 'claymore'
  )
}

export function getArtSetStat(setKey: ArtifactSetKey) {
  return allStats.art.data[setKey]
}

export function getWeaponStat(weaponKey: WeaponKey) {
  return allStats.weapon.data[weaponKey]
}
export function weaponHasRefinement(weaponKey: WeaponKey) {
  return getWeaponStat(weaponKey).rarity > 2
}
