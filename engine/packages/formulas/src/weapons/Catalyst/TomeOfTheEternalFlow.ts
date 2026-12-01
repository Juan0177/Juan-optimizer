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

export const key = 'TomeOfTheEternalFlow' satisfies WeaponKey
const data_gen = allStats.weapon.data[key]
const hp_arr = data_gen.refinementBonus.hp_
if (!hp_arr)
  throw new Error(`data_gen.refinementBonus.hp_ for ${key} was undefined`)
const charged_dmg_arr = [-1, 0.14, 0.18, 0.22, 0.26, 0.3]

export const hp_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, hp_arr)
)

export const [condHpChangesPath, condHpChanges] = cond(key, 'hpChanges')
export const hpChangesArr = range(1, 3)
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

export const data = dataObjForWeaponSheet(key, {
  premod: {
    hp_,
    charged_dmg_,
  },
})
