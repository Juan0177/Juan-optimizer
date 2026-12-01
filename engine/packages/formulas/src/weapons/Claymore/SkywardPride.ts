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

export const key = 'SkywardPride' satisfies WeaponKey

const dmgInc = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
const dmgPerc = [-1, 0.8, 1, 1.2, 1.4, 1.6]
export const all_dmg_ = subscript(input.weapon.refinement, dmgInc)
export const dmg = equal(
  input.weapon.key,
  key,
  customDmgNode(
    prod(
      subscript(input.weapon.refinement, dmgPerc, { unit: '%' }),
      input.total.atk
    ),
    'elemental',
    {
      hit: { ele: constant('physical') },
    }
  )
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      all_dmg_,
    },
  },
  {
    dmg,
  }
)
