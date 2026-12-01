import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  input,
  min,
  percent,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'EngulfingLightning' satisfies WeaponKey

const atk = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]
const atkMax = [-1, 0.8, 0.9, 1, 1.1, 1.2]
export const atk_ = equal(
  input.weapon.key,
  key,
  min(
    prod(
      subscript(input.weapon.refinement, atk),
      sum(input.premod.enerRech_, percent(-1))
    ),
    subscript(input.weapon.refinement, atkMax)
  ),
  { pivot: true }
)

const enerRech = [-1, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55]
export const [condPassivePath, condPassive] = cond(key, 'TimelessDream')
export const enerRech_ = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, enerRech)
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      atk_,
      enerRech_,
    },
  },
  {
    atk_,
  }
)
