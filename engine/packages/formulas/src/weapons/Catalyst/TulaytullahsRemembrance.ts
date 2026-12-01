import { range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  input,
  lookup,
  min,
  naught,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'TulaytullahsRemembrance' satisfies WeaponKey
const atkSPD_arr = [-1, 0.1, 0.125, 0.15, 0.175, 0.2]
const time_normal_dmg_arr = [-1, 0.048, 0.06, 0.072, 0.084, 0.096]
export const time_normal_dmg_stacksArr = range(1, 12)
const hit_normal_dmg_arr = [-1, 0.096, 0.12, 0.144, 0.168, 0.192]
export const hit_normal_dmg_stacksArr = range(1, 5) // Max stacks before we hit the normal dmg max
const max_normal_dmg_arr = [-1, 0.48, 0.6, 0.72, 0.84, 0.96]

export const atkSPD_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, atkSPD_arr)
)

export const [condTimePassivePath, condTimePassive] = cond(key, 'timePassive')
const time_normal_dmg_ = equal(
  input.weapon.key,
  key,
  lookup(
    condTimePassive,
    Object.fromEntries(
      time_normal_dmg_stacksArr.map((time) => [
        time,
        prod(
          time,
          subscript(input.weapon.refinement, time_normal_dmg_arr, {
            unit: '%',
          })
        ),
      ])
    ),
    naught,
    { path: 'normal_dmg_' }
  )
)

export const [condHitPassivePath, condHitPassive] = cond(key, 'hitPassive')
const hit_normal_dmg_ = equal(
  input.weapon.key,
  key,
  lookup(
    condHitPassive,
    Object.fromEntries(
      hit_normal_dmg_stacksArr.map((hit) => [
        hit,
        prod(
          hit,
          subscript(input.weapon.refinement, hit_normal_dmg_arr, { unit: '%' })
        ),
      ])
    ),
    naught,
    { path: 'normal_dmg_' }
  )
)

export const finalNormal_dmg_ = min(
  subscript(input.weapon.refinement, max_normal_dmg_arr, { unit: '%' }),
  sum(time_normal_dmg_, hit_normal_dmg_)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atkSPD_,
    normal_dmg_: finalNormal_dmg_,
  },
})
