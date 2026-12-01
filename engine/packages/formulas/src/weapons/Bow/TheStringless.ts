import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { input, subscript } from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'TheStringless' satisfies WeaponKey

const refinementVals = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]
export const skill_dmg_ = subscript(input.weapon.refinement, refinementVals)
export const burst_dmg_ = subscript(input.weapon.refinement, refinementVals)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    skill_dmg_,
    burst_dmg_,
  },
})
