import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript, sum } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'BeaconOfTheReedSea' satisfies WeaponKey

const afterSkillAtkArr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
export const [condAfterSkillPath, condAfterSkill] = cond(key, 'afterSkill')
export const afterSkill_atk_ = equal(
  input.weapon.key,
  key,
  equal(
    condAfterSkill,
    'on',
    subscript(input.weapon.refinement, afterSkillAtkArr, {
      path: 'atk_',
    })
  )
)

const afterDmgAtkArr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
export const [condAfterDmgPath, condAfterDmg] = cond(key, 'afterDmg')
export const afterDmg_atk_ = equal(
  input.weapon.key,
  key,
  equal(
    condAfterDmg,
    'on',
    subscript(input.weapon.refinement, afterDmgAtkArr, {
      path: 'atk_',
    })
  )
)

const noShieldHpArr = [-1, 0.32, 0.4, 0.48, 0.56, 0.64]
export const [condNoShieldPath, condNoShield] = cond(key, 'noShield')
export const noShield_hp_ = equal(
  input.weapon.key,
  key,
  equal(
    condNoShield,
    'on',
    subscript(input.weapon.refinement, noShieldHpArr, {
      path: 'hp_',
    })
  )
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      atk_: sum(afterSkill_atk_, afterDmg_atk_),
      hp_: noShield_hp_,
    },
  },
  {}
)
