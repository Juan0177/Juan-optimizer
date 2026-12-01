import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, percent, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'PrototypeCrescent' satisfies WeaponKey

const atk_s = [-1, 0.36, 0.45, 0.54, 0.63, 0.72]
export const [condPassivePath, condPassive] = cond(key, 'Unreturning')
export const atk_ = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, atk_s)
)
export const moveSPD_ = equal(condPassive, 'on', percent(0.1))

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    moveSPD_,
  },
})
