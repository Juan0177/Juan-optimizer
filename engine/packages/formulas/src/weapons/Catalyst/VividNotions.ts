import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript, sum } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'VividNotions' satisfies WeaponKey

const atk_arr = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]
export const atk_ = subscript(input.weapon.refinement, atk_arr)

export const [condDawnPath, condDawn] = cond(key, 'dawn')
const dawn_arr = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]
export const dawn_plunging_critDMG_ = equal(
  condDawn,
  'on',
  subscript(input.weapon.refinement, dawn_arr),
  { path: 'plunging_critDMG_' }
)

export const [condTwilightPath, condTwilight] = cond(key, 'twilight')
const twilight_arr = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]
export const twilight_plunging_critDMG_ = equal(
  condTwilight,
  'on',
  subscript(input.weapon.refinement, twilight_arr),
  { path: 'plunging_critDMG_' }
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    plunging_critDMG_: sum(dawn_plunging_critDMG_, twilight_plunging_critDMG_),
  },
})
