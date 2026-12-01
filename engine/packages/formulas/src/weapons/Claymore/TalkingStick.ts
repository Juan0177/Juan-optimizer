import { objKeyMap } from '@genshin-optimizer/common/util'
import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'TalkingStick' satisfies WeaponKey

const atk_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const all_ele_dmg_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]

export const [condAffectedPyroPath, condAffectedPyro] = cond(
  key,
  'affectedPyro'
)
export const atk_ = equal(
  condAffectedPyro,
  'on',
  subscript(input.weapon.refinement, atk_arr)
)

export const [condAffectedOtherPath, condAffectedOther] = cond(
  key,
  'affectedOther'
)
const all_ele_dmg_ = equal(
  condAffectedOther,
  'on',
  subscript(input.weapon.refinement, all_ele_dmg_arr)
)
export const all_ele_dmg_map = objKeyMap(
  allElementKeys.map((ele) => `${ele}_dmg_`),
  () => ({ ...all_ele_dmg_ })
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    ...all_ele_dmg_map,
  },
})
