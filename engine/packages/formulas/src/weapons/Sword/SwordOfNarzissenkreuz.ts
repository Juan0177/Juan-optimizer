import { objKeyMap } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  equal,
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { customDmgNode } from '../../characters/dataUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SwordOfNarzissenkreuz' satisfies WeaponKey

const dmg_arr = [-1, 1.6, 2, 2.4, 2.8, 3.2]
export const hasArkhe = lookup(
  input.charKey,
  objKeyMap(['Furina', 'Lynette', 'Clorinde', 'TravelerHydro'], () =>
    constant(1)
  ),
  naught
)
export const dmg = equal(
  input.weapon.key,
  key,
  equal(
    hasArkhe,
    0,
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
)

export const data = dataObjForWeaponSheet(key, undefined, {
  dmg,
})
