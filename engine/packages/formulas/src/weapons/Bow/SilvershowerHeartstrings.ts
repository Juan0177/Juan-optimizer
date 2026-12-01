import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  input,
  lookup,
  naught,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SilvershowerHeartstrings' satisfies WeaponKey

const stackHp_arrs = [
  [-1, 0.12, 0.15, 0.18, 0.21, 0.24],
  [-1, 0.24, 0.3, 0.36, 0.42, 0.48],
  [-1, 0.4, 0.5, 0.6, 0.7, 0.8],
]
const burst_critRate_arr = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]

export const blessingStacksArr = range(1, 3)
export const [condBlessingStacksPath, condBlessingStacks] = cond(
  key,
  'blessingStacks'
)
export const hp_ = lookup(
  condBlessingStacks,
  objKeyMap(blessingStacksArr, (stack) =>
    subscript(input.weapon.refinement, stackHp_arrs[stack - 1])
  ),
  naught
)

export const burst_critRate_ = equal(
  condBlessingStacks,
  '3',
  subscript(input.weapon.refinement, burst_critRate_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    hp_,
    burst_critRate_,
  },
})
