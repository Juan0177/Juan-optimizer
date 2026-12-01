import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  prod,
  subscript,
  sum,
  tally,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'JadeVista' satisfies WeaponKey

const atk_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
const eleMasArr = [-1, 64, 80, 96, 112, 128]
const sameEle = sum(lookup(input.charEle, tally, naught), -1)
const diffEle = sum(
  ...allElementKeys.map((ele) => unequal(input.charEle, ele, tally[ele]))
)
export const atk_ = prod(
  subscript(input.weapon.refinement, atk_arr, { unit: '%' }),
  diffEle
)
export const eleMas = prod(
  subscript(input.weapon.refinement, eleMasArr),
  sameEle
)
export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    eleMas,
  },
})
