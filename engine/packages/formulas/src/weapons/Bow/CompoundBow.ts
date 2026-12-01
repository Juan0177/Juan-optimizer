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

export const key = 'CompoundBow' satisfies WeaponKey

const atk_s = [-1, 0.04, 0.05, 0.06, 0.07, 0.08]
const atkSPD_s = [-1, 0.012, 0.015, 0.018, 0.021, 0.024]
export const [condPassivePath, condPassive] = cond(key, 'InfusionArrow')
export const atk_ = lookup(
  condPassive,
  {
    ...objKeyMap(range(1, 4), (i) =>
      prod(subscript(input.weapon.refinement, atk_s), i)
    ),
  },
  naught
)
export const atkSPD_ = lookup(
  condPassive,
  {
    ...objKeyMap(range(1, 4), (i) =>
      prod(subscript(input.weapon.refinement, atkSPD_s), i)
    ),
  },
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    atkSPD_,
  },
})
