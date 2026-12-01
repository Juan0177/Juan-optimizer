import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'DodocoTales' satisfies WeaponKey

const chargedDmgInc = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const atkInc = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]

export const [condNormalPath, condNormal] = cond(key, 'DodoventureNormal')
export const [condChargedPath, condCharged] = cond(key, 'DodoventureCharged')
export const charged_dmg_ = equal(
  'on',
  condNormal,
  subscript(input.weapon.refinement, chargedDmgInc)
)
export const atk_ = equal(
  'on',
  condCharged,
  subscript(input.weapon.refinement, atkInc)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    charged_dmg_,
    atk_,
  },
})
