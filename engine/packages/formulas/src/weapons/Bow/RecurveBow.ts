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

export const key = 'RecurveBow' satisfies WeaponKey

const healing_s = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
export const healing = infoMut(
  equal(
    input.weapon.key,
    key,
    customHealNode(
      prod(input.total.hp, subscript(input.weapon.refinement, healing_s))
    )
  ),
  { variant: 'heal' }
)

export const data = dataObjForWeaponSheet(key, undefined, { healing })
