import { range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FruitOfFulfillment' satisfies WeaponKey

const eleMasArr = [-1, 24, 27, 30, 33, 36]
export const [condStacksPath, condStacks] = cond(key, 'stacks')
export const stacksArr = range(1, 5)
export const eleMas = lookup(
  condStacks,
  Object.fromEntries(
    stacksArr.map((stacks) => [
      stacks,
      prod(subscript(input.weapon.refinement, eleMasArr), stacks),
    ])
  ),
  naught
)

export const atk_ = lookup(
  condStacks,
  Object.fromEntries(
    stacksArr.map((stacks) => [stacks, prod(percent(-0.05), stacks)])
  ),
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas,
    atk_,
  },
})
