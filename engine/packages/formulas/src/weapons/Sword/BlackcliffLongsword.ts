import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  input,
  lookup,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'BlackcliffLongsword' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'PressTheAdvantage')
export const opponentsDefeated = range(1, 3)
const atkInc = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
export const atk_ = prod(
  lookup(
    condPassive,
    objKeyMap(opponentsDefeated, (i) => constant(i)),
    0
  ),
  subscript(input.weapon.refinement, atkInc)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: atk_,
  },
})
