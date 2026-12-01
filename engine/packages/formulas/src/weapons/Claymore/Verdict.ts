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

export const key = 'Verdict' satisfies WeaponKey
const data_gen = allStats.weapon.data[key]

const atk_arr = data_gen.refinementBonus.atk_
if (!atk_arr)
  throw new Error(`data_gen.refinementBonus.atk_ for ${key} was undefined`)
const skill_dmg_arr = [-1, 0.18, 0.225, 0.27, 0.315, 0.36]

export const atk_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, atk_arr)
)

export const [condSealsPath, condSeals] = cond(key, 'seals')
export const sealsArr = range(1, 2)
export const skill_dmg_ = lookup(
  condSeals,
  objKeyMap(sealsArr, (stack) =>
    prod(
      stack,
      subscript(input.weapon.refinement, skill_dmg_arr, { unit: '%' })
    )
  ),
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    skill_dmg_,
  },
})
