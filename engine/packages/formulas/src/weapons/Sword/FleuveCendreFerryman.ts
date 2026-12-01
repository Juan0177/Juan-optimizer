import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FleuveCendreFerryman' satisfies WeaponKey

const skill_critRate_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
const enerRech_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]

export const skill_critRate_ = subscript(
  input.weapon.refinement,
  skill_critRate_arr
)

export const [condAfterSkillPath, condAfterSkill] = cond(key, 'afterSkill')
export const enerRech_ = equal(
  condAfterSkill,
  'on',
  subscript(input.weapon.refinement, enerRech_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    skill_critRate_,
    enerRech_,
  },
})
