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

export const key = 'PrototypeRancour' satisfies WeaponKey

export const [condStackPath, condStack] = cond(key, 'stack')
const bonusInc = [-1, 0.04, 0.05, 0.06, 0.07, 0.08]
export const atk_ = lookup(
  condStack,
  objKeyMap(range(1, 4), (i) =>
    prod(subscript(input.weapon.refinement, bonusInc, { unit: '%' }), i)
  ),
  naught
)
export const def_ = lookup(
  condStack,
  objKeyMap(range(1, 4), (i) =>
    prod(subscript(input.weapon.refinement, bonusInc, { unit: '%' }), i)
  ),
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    def_,
  },
})
