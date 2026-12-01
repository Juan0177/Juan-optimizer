import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, percent, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'TamayurateiNoOhanashi' satisfies WeaponKey

const atk_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
export const [condAfterSkillPath, condAfterSkill] = cond(key, 'afterSkill')
export const afterSkill_atk_ = equal(
  condAfterSkill,
  'on',
  subscript(input.weapon.refinement, atk_arr)
)
export const afterSkill_moveSPD_ = equal(condAfterSkill, 'on', percent(0.1))

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: afterSkill_atk_,
    moveSPD_: afterSkill_moveSPD_,
  },
})
