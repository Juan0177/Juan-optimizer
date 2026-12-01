import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FootprintOfTheRainbow' satisfies WeaponKey

const def_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
export const [condAfterSkillPath, condAfterSkill] = cond(key, 'afterSkill')
export const afterSkill_def_ = equal(
  condAfterSkill,
  'on',
  subscript(input.weapon.refinement, def_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    def_: afterSkill_def_,
  },
})
