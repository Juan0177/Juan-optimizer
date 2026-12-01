import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  equal,
  input,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { customDmgNode } from '../../characters/dataUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SkywardSpine' satisfies WeaponKey

const critRateInc = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
const dmgPerc = [-1, 0.4, 0.55, 0.7, 0.85, 1]
export const atkSPD_ = percent(0.12)
export const critRate_ = subscript(input.weapon.refinement, critRateInc)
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
      critRate_,
      atkSPD_,
    },
  },
  {
    dmg,
  }
)
