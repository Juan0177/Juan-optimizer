import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  greaterEq,
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'ChainBreaker' satisfies WeaponKey

const atk_arr = [-1, 0.048, 0.06, 0.072, 0.084, 0.096]
const eleMasArr = [-1, 24, 30, 36, 42, 48]

export const [condNatlanOrNonElePath, condNatlanOrNonEle] = cond(
  key,
  'natlanOrNonEle'
)
export const charArr = range(1, 4)
const charCount = lookup(
  condNatlanOrNonEle,
  objKeyMap(charArr, (n) => constant(n)),
  naught
)

export const atk_ = prod(
  subscript(input.weapon.refinement, atk_arr, { unit: '%' }),
  charCount
)
export const eleMas = greaterEq(
  charCount,
  3,
  subscript(input.weapon.refinement, eleMasArr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    eleMas,
  },
})
