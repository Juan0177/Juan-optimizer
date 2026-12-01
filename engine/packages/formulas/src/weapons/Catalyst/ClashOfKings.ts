import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'ClashOfKings' satisfies WeaponKey

const atk_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const eleMasArr = [-1, 100, 125, 150, 175, 200]

export const [condSkillPath, condSkill] = cond(key, 'skill')
export const skill_atk_ = equal(
  'on',
  condSkill,
  subscript(input.weapon.refinement, atk_arr)
)
export const skill_eleMas = equal(
  'on',
  condSkill,
  subscript(input.weapon.refinement, eleMasArr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: skill_atk_,
    eleMas: skill_eleMas,
  },
})
