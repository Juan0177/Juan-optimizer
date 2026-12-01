import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  prod,
  subscript,
  sum,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'HereticsMoltenBlade' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
export const passiveRange = range(0, 18)
const atk_arr = [-1, 0.18, 0.225, 0.27, 0.315, 0.36]
const addl_atk_arr = [-1, 0.01, 0.0125, 0.015, 0.0175, 0.02]
export const atk_ = unequal(
  condPassive,
  undefined,
  sum(
    lookup(
      condPassive,
      objKeyMap(passiveRange, (i) =>
        prod(i, subscript(input.weapon.refinement, addl_atk_arr, { unit: '%' }))
      ),
      0
    ),
    subscript(input.weapon.refinement, atk_arr, { unit: '%' })
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: atk_,
  },
})
