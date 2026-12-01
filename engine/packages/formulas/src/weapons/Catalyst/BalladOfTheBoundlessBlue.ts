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

export const key = 'BalladOfTheBoundlessBlue' satisfies WeaponKey

const normal_dmg_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
const charged_dmg_arr = [-1, 0.06, 0.075, 0.09, 0.105, 0.12]

export const [condHitsPath, condHits] = cond(key, 'hits')
export const hitsArr = range(1, 3)
export const normal_dmg_ = lookup(
  condHits,
  objKeyMap(hitsArr, (symbol) =>
    prod(
      symbol,
      subscript(input.weapon.refinement, normal_dmg_arr, { unit: '%' })
    )
  ),
  naught
)
export const charged_dmg_ = lookup(
  condHits,
  objKeyMap(hitsArr, (symbol) =>
    prod(
      symbol,
      subscript(input.weapon.refinement, charged_dmg_arr, { unit: '%' })
    )
  ),
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    normal_dmg_,
    charged_dmg_,
  },
})
