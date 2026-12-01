import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  equal,
  infoMut,
  input,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { customDmgNode } from '../../characters/dataUtil'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

// Song of Our Covenant: Reforged Blade after 5 s off the field in total, lost after 10 s on it
export const key = 'BlazingLionfang' satisfies WeaponKey

const atk_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const dmg_arr = [-1, 2.8, 3.5, 4.2, 4.9, 5.6]

// Reforged Blade: after 5s off-field (in total); lost after 10s on-field (in total)
export const [condReforgedPath, condReforged] = cond(key, 'reforgedBlade')
export const reforged_atk_ = infoMut(
  equal(condReforged, 'on', subscript(input.weapon.refinement, atk_arr)),
  { path: 'atk_' }
)
// while Reforged Blade is active: switching in during combat deals AoE DMG (once every 14s)
export const switchInDmg = equal(
  input.weapon.key,
  key,
  equal(
    condReforged,
    'on',
    customDmgNode(
      prod(
        subscript(input.weapon.refinement, dmg_arr, { unit: '%' }),
        input.total.atk
      ),
      'elemental',
      { hit: { ele: constant('physical') } }
    )
  )
)

export const data = dataObjForWeaponSheet(
  key,
  { premod: { atk_: reforged_atk_ } },
  { switchInDmg }
)
