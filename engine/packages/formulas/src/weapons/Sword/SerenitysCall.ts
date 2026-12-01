import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  greaterEq,
  input,
  subscript,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SerenitysCall' satisfies WeaponKey

const hp_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const gleam_hp_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]

export const [condAfterReactionPath, condAfterReaction] = cond(
  key,
  'afterReaction'
)

const hp_ = equal(
  condAfterReaction,
  'on',
  subscript(input.weapon.refinement, hp_arr, { unit: '%' })
)
const gleam_hp_ = equal(
  condAfterReaction,
  'on',
  greaterEq(
    tally.moonsign,
    2,
    subscript(input.weapon.refinement, gleam_hp_arr, { unit: '%' })
  )
)
export const totalHp_ = sum(hp_, gleam_hp_)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    hp_: totalHp_,
  },
})
