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

export const key = 'LuxuriousSeaLord' satisfies WeaponKey

const burst_dmg_Src = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
const dmg_Src = [-1, 1, 1.25, 1.5, 1.75, 2]
export const burst_dmg_ = subscript(input.weapon.refinement, burst_dmg_Src)
export const dmg = equal(
  input.weapon.key,
  key,
  customDmgNode(
    prod(
      subscript(input.weapon.refinement, dmg_Src, { unit: '%' }),
      input.total.atk
    ),
    'elemental',
    { hit: { ele: constant('physical') } }
  )
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      burst_dmg_,
    },
  },
  {
    dmg,
  }
)
