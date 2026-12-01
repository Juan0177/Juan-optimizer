import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FruitfulHook' satisfies WeaponKey

const plunging_critRate_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
export const plunging_critRate_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, plunging_critRate_arr, { unit: '%' })
)

export const [condAfterPlungingPath, condAfterPlunging] = cond(
  key,
  'afterPlunging'
)
const dmg_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
export const normal_dmg_ = equal(
  condAfterPlunging,
  'on',
  subscript(input.weapon.refinement, dmg_arr, { unit: '%' })
)
export const charged_dmg_ = { ...normal_dmg_ }
export const plunging_dmg_ = { ...normal_dmg_ }

export const data = dataObjForWeaponSheet(key, {
  premod: {
    plunging_critRate_,
    normal_dmg_,
    charged_dmg_,
    plunging_dmg_,
  },
})
