import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'DarkIronSword' satisfies WeaponKey

const atkInc = [-1, 0.2, 0.25, 0.3, 0.35, 0.5]
export const [condPassivePath, condPassive] = cond(key, 'Overloaded')
export const atk_ = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, atkInc, { unit: '%' })
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
  },
})
