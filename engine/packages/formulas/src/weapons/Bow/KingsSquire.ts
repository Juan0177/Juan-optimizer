import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  equal,
  input,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { customDmgNode } from '../../characters/dataUtil'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'KingsSquire' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
const eleMasArr = [-1, 60, 80, 100, 120, 140]
export const eleMas = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, eleMasArr)
)
const dmg_arr = [-1, 1, 1.2, 1.4, 1.6, 1.8]
export const dmg = equal(
  input.weapon.key,
  key,
  customDmgNode(
    prod(
      subscript(input.weapon.refinement, dmg_arr, { unit: '%' }),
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
      eleMas,
    },
  },
  {
    dmg,
  }
)
