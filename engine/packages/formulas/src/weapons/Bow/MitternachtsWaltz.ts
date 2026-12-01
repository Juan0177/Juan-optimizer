import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'MitternachtsWaltz' satisfies WeaponKey

const skill_dmg_s = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const normal_dmg_s = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]

export const [condSkillPath, condSkill] = cond(key, 'EvernightDuetSkill')
export const [condNormalPath, condNormal] = cond(key, 'EvernightDuetNormal')

export const skill_dmg_ = equal(
  condSkill,
  'on',
  subscript(input.weapon.refinement, skill_dmg_s)
)
export const normal_dmg_ = equal(
  condNormal,
  'on',
  subscript(input.weapon.refinement, normal_dmg_s)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    skill_dmg_,
    normal_dmg_,
  },
})
