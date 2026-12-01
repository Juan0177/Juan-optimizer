import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'ToukabouShigure' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
const all_dmg_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
export const all_dmg_ = equal(
  input.weapon.key,
  key,
  equal(
    condPassive,
    'on',
    subscript(input.weapon.refinement, all_dmg_arr, { unit: '%' })
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    all_dmg_,
  },
})
