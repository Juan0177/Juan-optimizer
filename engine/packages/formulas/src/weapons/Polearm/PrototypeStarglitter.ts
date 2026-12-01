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

export const key = 'PrototypeStarglitter' satisfies WeaponKey

export const [condStackPath, condStack] = cond(key, 'stack')
const dmgInc = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
export const normal_dmg_ = lookup(
  condStack,
  objKeyMap(range(1, 2), (i) =>
    prod(subscript(input.weapon.refinement, dmgInc, { unit: '%' }), i)
  ),
  naught
)
export const charged_dmg_ = lookup(
  condStack,
  objKeyMap(range(1, 2), (i) =>
    prod(subscript(input.weapon.refinement, dmgInc, { unit: '%' }), i)
  ),
  naught
)
export const data = dataObjForWeaponSheet(key, {
  premod: {
    normal_dmg_,
    charged_dmg_,
  },
})
