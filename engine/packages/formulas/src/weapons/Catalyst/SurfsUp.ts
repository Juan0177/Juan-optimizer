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
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SurfsUp' satisfies WeaponKey
const data_gen = allStats.weapon.data[key]

const hp_arr = data_gen.refinementBonus.hp_
if (!hp_arr)
  throw new Error(`data_gen.refinementBonus.hp_ for ${key} was undefined`)
const normal_dmg_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]

export const hp_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, hp_arr)
)

export const [condStacksPath, condStacks] = cond(key, 'stacks')
export const stacksArr = range(1, 4)
export const normal_dmg_ = lookup(
  condStacks,
  objKeyMap(stacksArr, (stack) =>
    prod(
      stack,
      subscript(input.weapon.refinement, normal_dmg_arr, { unit: '%' })
    )
  ),
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    hp_,
    normal_dmg_,
  },
})
