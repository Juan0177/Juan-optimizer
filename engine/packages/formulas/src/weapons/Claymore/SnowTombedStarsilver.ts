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

export const key = 'SnowTombedStarsilver' satisfies WeaponKey
const dmgAoePerc = [-1, 0.8, 0.95, 1.1, 1.25, 1.4]
const dmgCryoPerc = [-1, 2, 2.4, 2.8, 3.2, 3.6]
export const dmgAoe = equal(
  input.weapon.key,
  key,
  customDmgNode(
    prod(
      subscript(input.weapon.refinement, dmgAoePerc, { unit: '%' }),
      input.total.atk
    ),
    'elemental',
    {
      hit: { ele: constant('physical') },
    }
  )
)
export const dmgOnCryoOp = equal(
  input.weapon.key,
  key,
  customDmgNode(
    prod(
      subscript(input.weapon.refinement, dmgCryoPerc, { unit: '%' }),
      input.total.atk
    ),
    'elemental',
    {
      hit: { ele: constant('physical') },
    }
  )
)

export const data = dataObjForWeaponSheet(key, undefined, {
  dmgAoe,
  dmgOnCryoOp,
})
