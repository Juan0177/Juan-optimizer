import { objKeyValMap } from '@genshin-optimizer/common/util'
import {
  allLunarReactionKeys,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { equal, input, subscript, sum } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'NocturnesCurtainCall' satisfies WeaponKey

const hp_arr = [-1, 0.1, 0.12, 0.14, 0.16, 0.18]
// const energyArr = [-1, 14, 15, 16, 17, 18]
const condHp_arr = [-1, 0.14, 0.16, 0.18, 0.2, 0.22]
const lunarCritDMG_arr = [-1, 0.6, 0.8, 1, 1.2, 1.4]
export const hp_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, hp_arr, { path: 'hp_' })
)
export const [condPassivePath, condPassive] = cond(key, 'passive')
export const passiveHp_ = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, condHp_arr, { path: 'hp_' })
)
const passiveLunarCritDMG_ = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, lunarCritDMG_arr)
)
export const passiveLunarCritDMG_obj = objKeyValMap(
  allLunarReactionKeys,
  (k) => [`${k}_critDMG_`, { ...passiveLunarCritDMG_ }]
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    hp_: sum(hp_, passiveHp_),
    ...passiveLunarCritDMG_obj,
  },
})
