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

export const key = 'TravelersHandySword' satisfies WeaponKey

const hpRegenSrc = [-1, 0.01, 0.0125, 0.015, 0.0175, 0.02]
export const heal = infoMut(
  equal(
    input.weapon.key,
    key,
    customHealNode(
      prod(
        subscript(input.weapon.refinement, hpRegenSrc, { unit: '%' }),
        input.total.hp
      )
    )
  ),
  { variant: 'heal' }
)
export const data = dataObjForWeaponSheet(key, undefined, { heal })
