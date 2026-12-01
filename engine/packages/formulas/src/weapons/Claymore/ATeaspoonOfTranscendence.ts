import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'ATeaspoonOfTranscendence' satisfies WeaponKey

const atk_arr = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]
export const atk_ = subscript(input.weapon.refinement, atk_arr)

const stellar_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
export const [condPassivePath, condPassive] = cond(key, 'passive')
export const passiveArr = range(1, 3)
export const stellarconduct_dmg_ = prod(
  lookup(
    condPassive,
    objKeyMap(passiveArr, (stack) => constant(stack)),
    naught
  ),
  subscript(input.weapon.refinement, stellar_arr, { unit: '%' })
)
export const stellarswirl_dmg_ = prod(
  lookup(
    condPassive,
    objKeyMap(passiveArr, (stack) => constant(stack)),
    naught
  ),
  subscript(input.weapon.refinement, stellar_arr, { unit: '%' })
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    stellarconduct_dmg_,
    stellarswirl_dmg_,
  },
})
