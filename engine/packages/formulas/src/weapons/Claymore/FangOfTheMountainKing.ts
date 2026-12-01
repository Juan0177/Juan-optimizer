import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FangOfTheMountainKing' satisfies WeaponKey

export const [condStacksPath, condStacks] = cond(key, 'stacks')
export const stacksArr = range(1, 6)
const skill_dmg_arr = [-1, 0.1, 0.125, 0.15, 0.175, 0.2]
export const skill_dmg_ = lookup(
  condStacks,
  objKeyMap(stacksArr, (stack) =>
    prod(
      stack,
      subscript(input.weapon.refinement, skill_dmg_arr, { unit: '%' })
    )
  ),
  naught
)
export const burst_dmg_ = { ...skill_dmg_ }

export const data = dataObjForWeaponSheet(key, {
  premod: {
    skill_dmg_,
    burst_dmg_,
  },
})
