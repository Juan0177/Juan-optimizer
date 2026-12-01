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

export const key = 'RoyalBow' satisfies WeaponKey

const critRate_s = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
export const [condPassivePath, condPassive] = cond(key, 'Focus')
export const critRate_ = lookup(
  condPassive,
  {
    ...objKeyMap(range(1, 5), (i) =>
      prod(subscript(input.weapon.refinement, critRate_s), i)
    ),
  },
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    critRate_,
  },
})
