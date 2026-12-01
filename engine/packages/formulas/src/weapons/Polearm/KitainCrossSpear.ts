import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { input, subscript } from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'KitainCrossSpear' satisfies WeaponKey

const skill_dmgInc = [-1, 0.06, 0.075, 0.09, 0.105, 0.12]
export const skill_dmg_ = subscript(input.weapon.refinement, skill_dmgInc)
export const data = dataObjForWeaponSheet(key, {
  premod: {
    skill_dmg_,
  },
})
