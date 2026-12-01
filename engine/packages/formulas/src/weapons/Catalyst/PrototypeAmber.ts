import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  infoMut,
  input,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { customHealNode } from '../../characters/dataUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'PrototypeAmber' satisfies WeaponKey
const healPerc = [-1, 0.04, 0.045, 0.05, 0.055, 0.06]

export const heal = infoMut(
  equal(
    input.weapon.key,
    key,
    customHealNode(
      prod(
        subscript(input.weapon.refinement, healPerc, { unit: '%' }),
        input.total.hp
      )
    )
  ),
  { variant: 'heal' }
)
export const data = dataObjForWeaponSheet(key, undefined, { heal })
