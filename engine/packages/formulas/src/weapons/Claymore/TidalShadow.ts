import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'TidalShadow' satisfies WeaponKey

const atk_arr = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]

export const [condAfterHealPath, condAfterHeal] = cond(key, 'afterHeal')
export const atk_ = equal(
  condAfterHeal,
  'on',
  subscript(input.weapon.refinement, atk_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
  },
})
