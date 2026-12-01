import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'BlackTassel' satisfies WeaponKey

const dmgInc = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]
export const [condPassivePath, condPassive] = cond(key, 'PressTheAdvantage')
export const all_dmg_ = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, dmgInc)
)
export const data = dataObjForWeaponSheet(key, {
  premod: {
    all_dmg_,
  },
})
