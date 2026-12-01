import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'WolfFang' satisfies WeaponKey

const skillBurst_dmg_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const skillBurst_critRate_arr = [-1, 0.02, 0.025, 0.03, 0.035, 0.04]
export const stacksArr = range(1, 4)

export const skill_dmg_ = subscript(input.weapon.refinement, skillBurst_dmg_arr)
export const burst_dmg_ = { ...skill_dmg_ }

export const [condSkillStacksPath, condSkillStacks] = cond(key, 'skillStacks')
export const skill_critRate_ = prod(
  subscript(input.weapon.refinement, skillBurst_critRate_arr),
  lookup(
    condSkillStacks,
    objKeyMap(stacksArr, (stack) => constant(stack)),
    naught
  )
)

export const [condBurstStacksPath, condBurstStacks] = cond(key, 'burstStacks')
export const burst_critRate_ = prod(
  subscript(input.weapon.refinement, skillBurst_critRate_arr),
  lookup(
    condBurstStacks,
    objKeyMap(stacksArr, (stack) => constant(stack)),
    naught
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    skill_dmg_,
    burst_dmg_,
    skill_critRate_,
    burst_critRate_,
  },
})
