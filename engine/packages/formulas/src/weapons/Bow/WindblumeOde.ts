import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'WindblumeOde' satisfies WeaponKey

const atk_s = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
export const [condPassivePath, condPassive] = cond(key, 'WindblumeWish')
export const atk_ = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, atk_s)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
  },
})
