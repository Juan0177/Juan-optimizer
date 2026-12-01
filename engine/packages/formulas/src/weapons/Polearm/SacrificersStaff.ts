import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  input,
  lookup,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SacrificersStaff' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
export const skillHits = range(1, 3)
const atk_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
export const atk_ = prod(
  lookup(
    condPassive,
    objKeyMap(skillHits, (i) => constant(i)),
    0
  ),
  subscript(input.weapon.refinement, atk_arr)
)
const enerRech_arr = [-1, 0.06, 0.075, 0.09, 0.105, 0.12]
export const enerRech_ = prod(
  lookup(
    condPassive,
    objKeyMap(skillHits, (i) => constant(i)),
    0
  ),
  subscript(input.weapon.refinement, enerRech_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    enerRech_,
  },
})
