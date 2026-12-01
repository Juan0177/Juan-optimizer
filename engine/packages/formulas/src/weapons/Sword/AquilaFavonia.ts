import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  infoMut,
  input,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { customDmgNode, customHealNode } from '../../characters/dataUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'AquilaFavonia' satisfies WeaponKey
const data_gen = allStats.weapon.data[key]
const atkDealt = [-1, 2, 2.3, 2.6, 2.9, 3.2]
const hpRegen = [-1, 1, 1.15, 1.3, 1.45, 1.6]
const atk_arr = data_gen.refinementBonus.atk_
if (!atk_arr)
  throw new Error(`data_gen.refinementBonus.atk_ for ${key} was undefined`)
export const atk_ = subscript(input.weapon.refinement, atk_arr)
// (the heal and the DMG scale from total ATK, the heal with Healing Bonus, as kqmsim aquila.go)
export const heal = infoMut(
  equal(
    input.weapon.key,
    key,
    customHealNode(
      prod(
        subscript(input.weapon.refinement, hpRegen, { unit: '%' }),
        input.total.atk
      )
    )
  ),
  { variant: 'heal' }
)
export const dmg = equal(
  input.weapon.key,
  key,
  customDmgNode(
    prod(
      subscript(input.weapon.refinement, atkDealt, { unit: '%' }),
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
      atk_,
    },
  },
  {
    heal,
    dmg,
  }
)
