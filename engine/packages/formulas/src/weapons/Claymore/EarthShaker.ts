import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'EarthShaker' satisfies WeaponKey

const skill_dmg_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
export const [condPyroReactionPath, condPyroReaction] = cond(
  key,
  'pyroReaction'
)
export const pyroReaction_skill_dmg_ = equal(
  condPyroReaction,
  'on',
  subscript(input.weapon.refinement, skill_dmg_arr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    skill_dmg_: pyroReaction_skill_dmg_,
  },
})
