import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript, sum, unequal } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'CrimsonMoonsSemblance' satisfies WeaponKey

const dmg_1Arr = [-1, 0.12, 0.16, 0.2, 0.24, 0.28]
const dmg_2Arr = [-1, 0.24, 0.32, 0.4, 0.48, 0.56]

export const [condBondPath, condBond] = cond(key, 'bond')

export const dmg_1 = unequal(
  condBond,
  undefined,
  subscript(input.weapon.refinement, dmg_1Arr),
  { path: 'all_dmg_' }
)
const dmg_2 = equal(
  condBond,
  '2',
  subscript(input.weapon.refinement, dmg_2Arr),
  { path: 'all_dmg_' }
)

export const all_dmg_ = sum(dmg_1, dmg_2)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    all_dmg_: all_dmg_,
  },
})
