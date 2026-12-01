import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript, sum } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'MountainBracingBolt' satisfies WeaponKey

const skill_dmg_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
export const skill_dmg_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, skill_dmg_arr, {
    path: 'skill_dmg_',
    unit: '%',
  })
)

export const [condAfterOtherSkillPath, condAfterOtherSkill] = cond(
  key,
  'afterOtherSkill'
)
const dmg_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
export const skill_dmg_2 = equal(
  condAfterOtherSkill,
  'on',
  subscript(input.weapon.refinement, dmg_arr, { path: 'skill_dmg_', unit: '%' })
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    skill_dmg_: sum(skill_dmg_, skill_dmg_2),
  },
})
