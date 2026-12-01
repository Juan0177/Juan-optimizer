import { objKeyMap, objKeyValMap, range } from '@genshin-optimizer/common/util'
import {
  allStellarReactionKeys,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  compareEq,
  constant,
  equal,
  input,
  lookup,
  prod,
  subscript,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'NewBough' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
export const stacksArr = range(1, 3)
const atk_arr = [-1, 0.04, 0.05, 0.06, 0.07, 0.08]
const eleMasArr = [-1, 20, 25, 30, 35, 40]
const stellarAtk_arr = [-1, 0.06, 0.075, 0.09, 0.105, 0.12]
const stellar_dmg_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
const stacks = lookup(
  condPassive,
  objKeyMap(stacksArr, (i) => constant(i)),
  0
)
export const atk_ = prod(
  stacks,
  compareEq(
    input.flags.radiance,
    undefined,
    subscript(input.weapon.refinement, atk_arr, { unit: '%' }),
    subscript(input.weapon.refinement, stellarAtk_arr, { unit: '%' })
  )
)
export const eleMas = equal(
  input.flags.radiance,
  undefined,
  prod(stacks, subscript(input.weapon.refinement, eleMasArr))
)
export const stellar_dmg_obj = objKeyValMap(allStellarReactionKeys, (k) => [
  `${k}_dmg_`,
  unequal(
    input.flags.radiance,
    undefined,
    prod(stacks, subscript(input.weapon.refinement, stellar_dmg_arr))
  ),
])

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: atk_,
    eleMas,
    ...stellar_dmg_obj,
  },
})
