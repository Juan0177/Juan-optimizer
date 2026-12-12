import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FerrousShadow' satisfies WeaponKey

/** The HP share at or under which it applies (the rotation simulation reads tracked HP) */
export const hpThreshold = [-1, 0.7, 0.75, 0.8, 0.85, 0.9]
const bonusInc = [-1, 0.3, 0.35, 0.4, 0.45, 0.5]
export const [condPassivePath, condPassive] = cond(key, 'Unbending')
export const charged_dmg_ = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, bonusInc)
)
export const data = dataObjForWeaponSheet(key, {
  premod: {
    charged_dmg_,
  },
})
