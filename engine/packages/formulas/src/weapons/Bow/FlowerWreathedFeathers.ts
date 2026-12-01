import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FlowerWreathedFeathers' satisfies WeaponKey
const charged_dmg_arr = [-1, 0.06, 0.075, 0.09, 0.105, 0.12]

export const [condPassivePath, condPassive] = cond(key, 'passive')
export const passiveArr = range(1, 6)
export const charged_dmg_ = lookup(
  condPassive,
  objKeyMap(passiveArr, (i) =>
    prod(subscript(input.weapon.refinement, charged_dmg_arr, { unit: '%' }), i)
  ),
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    charged_dmg_,
  },
})
