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

export const key = 'CashflowSupervision' satisfies WeaponKey
const data_gen = allStats.weapon.data[key]

const atk_arr = data_gen.refinementBonus.atk_
if (!atk_arr)
  throw new Error(`data_gen.refinementBonus.atk_ for ${key} was undefined`)
const normal_dmg_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const charged_dmg_arr = [-1, 0.14, 0.175, 0.21, 0.245, 0.28]
const stellarconduct_dmg_arr = [-1, 0.14, 0.175, 0.21, 0.245, 0.28]
const atkSPD_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]

export const atk_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, atk_arr)
)

export const [condHpChangesPath, condHpChanges] = cond(key, 'hpChanges')
export const hpChangesArr = range(1, 3)
export const normal_dmg_ = lookup(
  condHpChanges,
  objKeyMap(hpChangesArr, (symbol) =>
    prod(
      symbol,
      subscript(input.weapon.refinement, normal_dmg_arr, { unit: '%' })
    )
  ),
  naught
)
export const charged_dmg_ = lookup(
  condHpChanges,
  objKeyMap(hpChangesArr, (symbol) =>
    prod(
      symbol,
      subscript(input.weapon.refinement, charged_dmg_arr, { unit: '%' })
    )
  ),
  naught
)
export const stellarconduct_dmg_ = lookup(
  condHpChanges,
  objKeyMap(hpChangesArr, (symbol) =>
    prod(
      symbol,
      subscript(input.weapon.refinement, stellarconduct_dmg_arr, { unit: '%' })
    )
  ),
  naught
)
export const atkSPD_ = equal(
  condHpChanges,
  '3',
  subscript(input.weapon.refinement, atkSPD_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    normal_dmg_,
    charged_dmg_,
    stellarconduct_dmg_,
    atkSPD_,
  },
})
