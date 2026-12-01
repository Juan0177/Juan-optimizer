import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'Frostbreath' satisfies WeaponKey

const atk_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]

export const [condreactPath, condReact] = cond(key, 'react')
export const react_atk_ = equal(
  'on',
  condReact,
  subscript(input.weapon.refinement, atk_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: react_atk_,
  },
})
