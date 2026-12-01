import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, prod, subscript } from '@genshin-optimizer/gi/wr'
import { customDmgNode } from '../../characters/dataUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'EndOfTheLine' satisfies WeaponKey

const dmgArr = [-1, 0.8, 1, 1.2, 1.4, 1.6]
export const dmg = equal(
  input.weapon.key,
  key,
  customDmgNode(
    prod(
      subscript(input.weapon.refinement, dmgArr, { unit: '%' }),
      input.total.atk
    ),
    'elemental'
  )
)

export const data = dataObjForWeaponSheet(key, undefined, { dmg })
