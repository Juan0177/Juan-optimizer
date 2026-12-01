import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript, sum } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'Azurelight' satisfies WeaponKey

const skillAtk_arr = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]
const noEnergyAtk_arr = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]
const noEnergyCritDMG_arr = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]
export const [condAfterSkillPath, condAfterSkill] = cond(key, 'afterSkill')
export const [condNoEnergyPath, condNoEnergy] = cond(key, 'noEnergy')
export const afterSkillAtk_ = equal(
  'on',
  condAfterSkill,
  subscript(input.weapon.refinement, skillAtk_arr),
  { path: 'atk_' }
)
export const noEnergyAtk_ = equal(
  'on',
  condAfterSkill,
  equal(
    condNoEnergy,
    'on',
    subscript(input.weapon.refinement, noEnergyAtk_arr)
  ),
  { path: 'atk_' }
)
export const noEnergyCritDMG_ = equal(
  'on',
  condAfterSkill,
  equal(
    condNoEnergy,
    'on',
    subscript(input.weapon.refinement, noEnergyCritDMG_arr)
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: sum(afterSkillAtk_, noEnergyAtk_),
    critDMG_: noEnergyCritDMG_,
  },
})
