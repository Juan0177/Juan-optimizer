import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  percent,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'Slingshot' satisfies WeaponKey

const dmg_arr = [-1, 0.36, 0.42, 0.48, 0.54, 0.6]

export const [condPassivePath, condPassive] = cond(key, 'Slingshot')
export const normal_dmg_ = lookup(
  condPassive,
  {
    less: subscript(input.weapon.refinement, dmg_arr, { path: 'normal_dmg_' }),
    more: percent(-0.1, { path: 'normal_dmg_' }),
  },
  naught
)
export const charged_dmg_ = { ...normal_dmg_ }

export const data = dataObjForWeaponSheet(key, {
  premod: {
    normal_dmg_,
    charged_dmg_,
  },
})
