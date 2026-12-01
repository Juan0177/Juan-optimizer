import { objKeyMap, objKeyValMap, range } from '@genshin-optimizer/common/util'
import {
  allStellarReactionKeys,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { equal, input, lookup, prod, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'WhitelakeFrostfeather' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
export const passiveRange = range(1, 3)
const atk_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
export const atk_ = lookup(
  condPassive,
  objKeyMap(passiveRange, (i) =>
    prod(i, subscript(input.weapon.refinement, atk_arr, { unit: '%' }))
  ),
  0
)
const stellar_critDMG_arr = [-1, 0.5, 0.65, 0.8, 0.95, 1.1]
export const stellar_critDMG_obj = objKeyValMap(allStellarReactionKeys, (k) => [
  `${k}_critDMG_`,
  equal(
    condPassive,
    '3',
    subscript(input.weapon.refinement, stellar_critDMG_arr)
  ),
])

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: atk_,
    ...stellar_critDMG_obj,
  },
})
