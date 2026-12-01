import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  equal,
  input,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { customDmgNode } from '../../characters/dataUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SkywardAtlas' satisfies WeaponKey

const dmgBonus = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
export const eleBonus_ = Object.fromEntries(
  allElementKeys.map((ele) => [
    ele,
    subscript(input.weapon.refinement, dmgBonus),
  ])
)
const dmgPerc = [-1, 1.6, 2, 2.4, 2.8, 3.2]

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
      ...Object.fromEntries(
        allElementKeys.map((ele) => [`${ele}_dmg_`, eleBonus_[ele]])
      ),
    },
  },
  { dmg }
)
