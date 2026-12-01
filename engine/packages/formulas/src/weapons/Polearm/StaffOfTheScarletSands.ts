import { range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  input,
  lookup,
  naught,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'StaffOfTheScarletSands' satisfies WeaponKey

export const [condStacksPath, condStacks] = cond(key, 'stacks')

const baseAtkArr = [-1, 0.52, 0.65, 0.78, 0.91, 1.04]
const stacksAttArr = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]
export const stacksArr = range(1, 3)
export const baseAtk = equal(
  input.weapon.key,
  key,
  prod(
    subscript(input.weapon.refinement, baseAtkArr, { unit: '%' }),
    input.premod.eleMas
  ),
  { path: 'atk' }
)
export const stacksAtk = lookup(
  condStacks,
  Object.fromEntries(
    stacksArr.map((stack) => [
      stack,
      prod(
        stack,
        subscript(input.weapon.refinement, stacksAttArr, { unit: '%' }),
        input.premod.eleMas
      ),
    ])
  ),
  naught,
  { path: 'atk' }
)
const atk = equal(input.weapon.key, key, sum(baseAtk, stacksAtk))

export const data = dataObjForWeaponSheet(
  key,
  {
    total: {
      atk,
    },
  },
  {
    atk,
  }
)
