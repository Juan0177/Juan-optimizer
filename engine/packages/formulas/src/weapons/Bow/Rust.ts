import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { constant, input, subscript } from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'Rust' satisfies WeaponKey

const normal_dmg_s = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]

export const normal_dmg_ = subscript(input.weapon.refinement, normal_dmg_s)
export const charged_dmg_ = constant(-0.1)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    normal_dmg_,
    charged_dmg_,
  },
})
