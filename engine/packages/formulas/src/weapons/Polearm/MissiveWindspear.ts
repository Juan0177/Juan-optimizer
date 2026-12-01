import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'MissiveWindspear' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
const atk_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
const emArr = [-1, 48, 60, 72, 84, 96]
export const atk_ = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, atk_arr, { unit: '%' })
)
export const eleMas = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, emArr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    eleMas,
  },
})
