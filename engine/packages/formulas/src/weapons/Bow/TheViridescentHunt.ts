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

export const key = 'TheViridescentHunt' satisfies WeaponKey

const dmgPerc_s = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]
export const dmg = equal(
  input.weapon.key,
  key,
  customDmgNode(
    prod(subscript(input.weapon.refinement, dmgPerc_s), input.total.atk),
    'elemental',
    { hit: { ele: constant('physical') } }
  )
)

export const data = dataObjForWeaponSheet(key, undefined, { dmg })
