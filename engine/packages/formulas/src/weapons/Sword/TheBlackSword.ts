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

export const key = 'TheBlackSword' satisfies WeaponKey

const autoSrc = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const hpRegenSrc = [-1, 0.6, 0.7, 0.8, 0.9, 1]
export const normal_dmg_ = subscript(input.weapon.refinement, autoSrc)
export const charged_dmg_ = subscript(input.weapon.refinement, autoSrc)
export const heal = infoMut(
  equal(
    input.weapon.key,
    key,
    customHealNode(
      prod(
        subscript(input.weapon.refinement, hpRegenSrc, { unit: '%' }),
        input.total.atk
      )
    )
  ),
  { variant: 'heal' }
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      normal_dmg_,
      charged_dmg_,
    },
  },
  { heal }
)
