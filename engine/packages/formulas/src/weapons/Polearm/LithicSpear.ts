import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { input, prod, subscript, tally } from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'LithicSpear' satisfies WeaponKey

const atkInc = [-1, 0.07, 0.08, 0.09, 0.1, 0.11]
const critInc = [-1, 0.03, 0.04, 0.05, 0.06, 0.07]
export const atk_ = prod(
  subscript(input.weapon.refinement, atkInc, { unit: '%' }),
  tally.liyue
)
export const critRate_ = prod(
  subscript(input.weapon.refinement, critInc, { unit: '%' }),
  tally.liyue
)
export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    critRate_,
  },
})
