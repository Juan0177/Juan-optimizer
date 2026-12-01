import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SolarPearl' satisfies WeaponKey

const refinementVals = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]

export const [condNormalPath, condNormal] = cond(key, 'solarShineNormal')
export const [condSkillBurstPath, condSkillBurst] = cond(
  key,
  'solarShineSkillBurst'
)
const refineVal = subscript(input.weapon.refinement, refinementVals)
export const skill_dmg_ = equal('normal', condNormal, refineVal)
export const burst_dmg_ = { ...skill_dmg_ }
export const normal_dmg_ = equal('skillBurst', condSkillBurst, refineVal)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    skill_dmg_,
    burst_dmg_,
    normal_dmg_,
  },
})
