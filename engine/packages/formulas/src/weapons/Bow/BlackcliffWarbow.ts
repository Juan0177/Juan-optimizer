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

export const key = 'BlackcliffWarbow' satisfies WeaponKey
const atkInc = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]

export const [condPassivePath, condPassive] = cond(key, 'PressTheAdvantage')
export const atk_ = lookup(
  condPassive,
  {
    ...objKeyMap(range(1, 3), (i) =>
      prod(subscript(input.weapon.refinement, atkInc), i)
    ),
  },
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
  },
})
