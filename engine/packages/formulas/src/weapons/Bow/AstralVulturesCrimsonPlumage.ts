import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  greaterEq,
  input,
  subscript,
  sum,
  tally,
  target,
  threshold,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'AstralVulturesCrimsonPlumage' satisfies WeaponKey

const atk_arr = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]
const charged_dmg_arr1 = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const charged_dmg_arr2 = [-1, 0.48, 0.6, 0.72, 0.84, 0.96]
const burst_dmg_arr1 = [-1, 0.1, 0.125, 0.15, 0.175, 0.2]
const burst_dmg_arr2 = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]

export const [condPassivePath, condPassive] = cond(key, 'passive')
export const atk_ = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, atk_arr)
)
const otherEleMembers = sum(
  ...allElementKeys.map((ele) => unequal(target.charEle, ele, tally[ele]))
)
export const charged_dmg_ = threshold(
  otherEleMembers,
  2,
  subscript(input.weapon.refinement, charged_dmg_arr2),
  greaterEq(
    otherEleMembers,
    1,
    subscript(input.weapon.refinement, charged_dmg_arr1)
  )
)
export const burst_dmg_ = threshold(
  otherEleMembers,
  2,
  subscript(input.weapon.refinement, burst_dmg_arr2),
  greaterEq(
    otherEleMembers,
    1,
    subscript(input.weapon.refinement, burst_dmg_arr1)
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    charged_dmg_,
    burst_dmg_,
  },
})
