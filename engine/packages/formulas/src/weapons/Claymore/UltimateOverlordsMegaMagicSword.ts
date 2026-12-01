import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  equal,
  input,
  lookup,
  naught,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'UltimateOverlordsMegaMagicSword' satisfies WeaponKey
const data_gen = allStats.weapon.data[key]

const atk_arr = data_gen.refinementBonus.atk_
if (!atk_arr)
  throw new Error(`data_gen.refinementBonus.atk_ for ${key} was undefined`)
const atk2_arr = [-1, 0.01, 0.0125, 0.015, 0.0175, 0.02]

export const atk_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, atk_arr),
  { path: 'atk_' }
)

export const [condMelusinesPath, condMelusines] = cond(key, 'melusines')
export const melusinesArr = range(1, 12)
export const atk_2 = lookup(
  condMelusines,
  objKeyMap(melusinesArr, (stack) =>
    prod(stack, subscript(input.weapon.refinement, atk2_arr, { unit: '%' }))
  ),
  naught,
  { path: 'atk_' }
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: sum(atk_, atk_2),
  },
})
