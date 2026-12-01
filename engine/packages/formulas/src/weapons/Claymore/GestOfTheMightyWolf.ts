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
  tally,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'GestOfTheMightyWolf' satisfies WeaponKey

const dmg_arr = [-1, 0.075, 0.095, 0.115, 0.135, 0.155]
const critDMG_arr = [-1, 0.075, 0.095, 0.115, 0.135, 0.155]
export const atkSPD_ = constant(0.1)

export const [condStacksPath, condStacks] = cond(key, 'stacks')
export const stacksArr = range(1, 4)
const stacks = lookup(
  condStacks,

  objKeyMap(stacksArr, (symbol) => constant(symbol)),
  naught
)
export const dmg_ = prod(
  stacks,
  subscript(input.weapon.refinement, dmg_arr, { unit: '%' })
)
export const critDMG_ = greaterEq(
  tally.hexerei,
  2,
  prod(stacks, subscript(input.weapon.refinement, critDMG_arr, { unit: '%' }))
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    all_dmg_: dmg_,
    critDMG_,
    atkSPD_,
  },
})
