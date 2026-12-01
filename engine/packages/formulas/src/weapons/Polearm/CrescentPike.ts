import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  equal,
  input,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { customDmgNode } from '../../characters/dataUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'CrescentPike' satisfies WeaponKey

const atkInc = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]

export const hit = equal(
  input.weapon.key,
  key,
  customDmgNode(
    prod(
      input.total.atk,
      subscript(input.weapon.refinement, atkInc, { unit: '%' })
    ),
    'elemental',
    {
      hit: { ele: constant('physical') },
    }
  )
)
export const data = dataObjForWeaponSheet(key, undefined, { hit })
