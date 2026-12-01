import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'CalamityOfEshu' satisfies WeaponKey

const dmg_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const critRate_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
export const [condPassivePath, condPassive] = cond(key, 'passive')
export const normal_dmg_ = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, dmg_arr, { unit: '%' })
)
export const charged_dmg_ = { ...normal_dmg_ }
export const normal_critRate_ = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, critRate_arr, { unit: '%' })
)
export const charged_critRate_ = { ...normal_critRate_ }

export const data = dataObjForWeaponSheet(key, {
  premod: {
    normal_dmg_,
    charged_dmg_,
    normal_critRate_,
    charged_critRate_,
  },
})
