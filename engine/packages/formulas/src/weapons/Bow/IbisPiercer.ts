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

export const key = 'IbisPiercer' satisfies WeaponKey

export const stacksArr = range(1, 2)
const emArr = [-1, 40, 50, 60, 70, 80]

export const [condPassiveStacksPath, condPassiveStacks] = cond(
  key,
  'passiveStacks'
)
export const eleMas = lookup(
  condPassiveStacks,
  objKeyMap(stacksArr, (stack) =>
    prod(subscript(input.weapon.refinement, emArr), stack)
  ),
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas,
  },
})
