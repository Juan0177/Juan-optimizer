import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  greaterEq,
  input,
  subscript,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'BlackmarrowLantern' satisfies WeaponKey

const bloom_dmg_arr = [-1, 0.48, 0.6, 0.72, 0.84, 0.96]
const lunarbloom_dmg_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
const gleam_lunarbloom_dmg_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]

export const bloom_dmg_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, bloom_dmg_arr, { unit: '%' })
)
const lunarbloom_dmg_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, lunarbloom_dmg_arr, { unit: '%' })
)
const gleam_lunarbloom_dmg_ = equal(
  input.weapon.key,
  key,
  greaterEq(
    tally.moonsign,
    2,
    subscript(input.weapon.refinement, gleam_lunarbloom_dmg_arr, { unit: '%' })
  )
)
export const totalLunarbloom_dmg_ = sum(lunarbloom_dmg_, gleam_lunarbloom_dmg_)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    bloom_dmg_,
    lunarbloom_dmg_: totalLunarbloom_dmg_,
  },
})
