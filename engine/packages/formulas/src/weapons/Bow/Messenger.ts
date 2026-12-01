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

export const key = 'Messenger' satisfies WeaponKey

const dmg_s = [-1, 1, 1.25, 1.5, 1.75, 2]
export const dmg = equal(
  input.weapon.key,
  key,
  customDmgNode(
    prod(subscript(input.weapon.refinement, dmg_s), input.total.atk),
    'elemental',
    { hit: { ele: constant('physical') } }
  )
)

export const data = dataObjForWeaponSheet(key, undefined, { dmg })
