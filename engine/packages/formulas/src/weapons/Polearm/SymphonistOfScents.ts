import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equalStr,
  input,
  subscript,
  sum,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SymphonistOfScents' satisfies WeaponKey

const atk_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
const offField_atk_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
const team_atk_arr = [-1, 0.32, 0.4, 0.48, 0.56, 0.64]

export const atk_ = subscript(input.weapon.refinement, atk_arr, {
  path: 'atk_',
})
export const offField_atk_ = unequal(
  input.charKey,
  input.activeCharKey,
  subscript(input.weapon.refinement, offField_atk_arr, { path: 'atk_' })
)

export const [condHealingPath, condHealing] = cond(key, 'healing')
const nonstackWrite = equalStr(condHealing, 'on', input.charKey)
export const [healing_atk_, healing_atk_inactive] = nonStackBuff(
  'symphonist',
  'atk_',
  subscript(input.weapon.refinement, team_atk_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: sum(atk_, offField_atk_),
  },
  teamBuff: {
    premod: { atk_: healing_atk_ },
    nonStacking: { symphonist: nonstackWrite },
  },
})
