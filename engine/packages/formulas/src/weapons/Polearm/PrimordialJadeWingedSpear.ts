import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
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

export const key = 'PrimordialJadeWingedSpear' satisfies WeaponKey

export const [condStackPath, condStack] = cond(key, 'stack')
const atkInc = [-1, 0.032, 0.039, 0.046, 0.053, 0.06]
const allDmgInc = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
export const atk_ = lookup(
  condStack,
  objKeyMap(range(1, 7), (i) =>
    prod(subscript(input.weapon.refinement, atkInc, { unit: '%' }), i)
  ),
  naught
)
export const all_dmg_ = equal(
  condStack,
  '7',
  subscript(input.weapon.refinement, allDmgInc, { unit: '%' })
)
export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    all_dmg_,
  },
})
