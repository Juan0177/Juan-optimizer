import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'RainbowSerpentsRainBow' satisfies WeaponKey

const atk_arr = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]

export const [condPassivePath, condPassive] = cond(key, 'passive')

export const atk_ = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, atk_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
  },
})
