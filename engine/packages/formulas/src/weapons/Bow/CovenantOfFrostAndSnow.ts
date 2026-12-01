import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'CovenantOfFrostAndSnow' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
const eleMasArr = [-1, 120, 150, 180, 210, 240]
export const eleMas = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, eleMasArr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas,
  },
})
