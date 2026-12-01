import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'Absolution' satisfies WeaponKey
const data_gen = allStats.weapon.data[key]

const critDMG_arr = data_gen.refinementBonus.critDMG_!
export const critDMG_ = subscript(input.weapon.refinement, critDMG_arr)

const dmg_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
export const bondStacksArr = range(1, 3)
export const [condBondStacksPath, condBondStacks] = cond(key, 'bondStacks')
export const bondStacks_dmg_ = lookup(
  condBondStacks,
  objKeyMap(bondStacksArr, (stack) =>
    prod(subscript(input.weapon.refinement, dmg_arr), stack)
  ),
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    critDMG_,
    all_dmg_: bondStacks_dmg_,
  },
})
