import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'ProspectorsDrill' satisfies WeaponKey

const atk_arr = [-1, 0.03, 0.04, 0.05, 0.06, 0.07]
const all_ele_dmg_arr = [-1, 0.07, 0.085, 0.1, 0.115, 0.13]

export const [condSymbolsConsumedPath, condMarksConsumed] = cond(
  key,
  'marksConsumed'
)
export const marksConsumedArr = range(1, 3)
export const atk_ = lookup(
  condMarksConsumed,
  objKeyMap(marksConsumedArr, (symbol) =>
    prod(symbol, subscript(input.weapon.refinement, atk_arr, { unit: '%' }))
  ),
  naught
)
const ele_dmg_ = lookup(
  condMarksConsumed,
  objKeyMap(marksConsumedArr, (symbol) =>
    prod(
      symbol,
      subscript(input.weapon.refinement, all_ele_dmg_arr, { unit: '%' })
    )
  ),
  naught
)
export const all_ele_dmg_ = objKeyMap(
  allElementKeys.map((ele) => `${ele}_dmg_`),
  () => ({ ...ele_dmg_ })
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    ...all_ele_dmg_,
  },
})
