import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'TwinNephrite' satisfies WeaponKey

const refineInc = [-1, 0.12, 0.14, 0.16, 0.18, 0.2]

export const [condPassivePath, condPassive] = cond(key, 'GuerillaTactics')
export const atk_ = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, refineInc)
)
export const moveSPD_ = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, refineInc)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    moveSPD_,
  },
})
