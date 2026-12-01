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

export const key = 'SilverLight' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
export const stacksArr = range(1, 2)
const eleMasArr = [-1, 52, 65, 78, 91, 104]
const stacks = lookup(
  condPassive,
  objKeyMap(stacksArr, (i) => constant(i)),
  0
)
export const eleMas = prod(
  stacks,
  subscript(input.weapon.refinement, eleMasArr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas,
  },
})
