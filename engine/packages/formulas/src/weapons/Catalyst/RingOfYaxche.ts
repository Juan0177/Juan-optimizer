import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, min, prod, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'RingOfYaxche' satisfies WeaponKey

const normal_dmg_arr = [-1, 0.006, 0.007, 0.008, 0.009, 0.01]
const max_normal_dmg_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
export const [condAfterSkillPath, condAfterSkill] = cond(key, 'afterSkill')
export const afterSkill_normal_dmg_ = equal(
  input.weapon.key,
  key,
  equal(
    condAfterSkill,
    'on',
    min(
      prod(
        subscript(input.weapon.refinement, normal_dmg_arr, { unit: '%' }),
        input.total.hp,
        1 / 1000
      ),
      subscript(input.weapon.refinement, max_normal_dmg_arr, { unit: '%' })
    )
  )
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      normal_dmg_: afterSkill_normal_dmg_,
    },
  },
  {
    afterSkill_normal_dmg_,
  }
)
