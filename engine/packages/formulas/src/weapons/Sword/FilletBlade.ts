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

export const key = 'FilletBlade' satisfies WeaponKey

const dmg_Src = [-1, 2.4, 2.8, 3.2, 3.6, 4]
export const dmg_ = equal(
  input.weapon.key,
  key,
  customDmgNode(
    prod(
      subscript(input.weapon.refinement, dmg_Src, { unit: '%' }),
      input.premod.atk
    ),
    'elemental',
    {
      hit: { ele: constant('physical') },
    }
  )
)

export const data = dataObjForWeaponSheet(key, undefined, {
  dmg_,
})
