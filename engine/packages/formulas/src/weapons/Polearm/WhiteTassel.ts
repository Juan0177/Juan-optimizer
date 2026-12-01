import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { input, subscript } from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'WhiteTassel' satisfies WeaponKey
const dmgInc = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]
export const normal_dmg_ = subscript(input.weapon.refinement, dmgInc)
export const data = dataObjForWeaponSheet(key, {
  premod: {
    normal_dmg_,
  },
})
