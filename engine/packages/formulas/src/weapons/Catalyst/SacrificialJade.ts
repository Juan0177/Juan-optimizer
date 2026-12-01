import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SacrificialJade' satisfies WeaponKey

const hp_arr = [-1, 0.32, 0.4, 0.48, 0.56, 0.64]
const eleMasArr = [-1, 40, 50, 60, 70, 80]

export const [condOffFieldPath, condOffField] = cond(key, 'offField')
export const hp_ = equal(
  condOffField,
  'on',
  subscript(input.weapon.refinement, hp_arr)
)
export const eleMas = equal(
  condOffField,
  'on',
  subscript(input.weapon.refinement, eleMasArr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas,
    hp_,
  },
})
