import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, prod, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SturdyBone' satisfies WeaponKey

const normal_dmgInc_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]

export const [condAfterSprintPath, condAfterSprint] = cond(key, 'afterSprint')
export const normal_dmgInc = equal(
  input.weapon.key,
  key,
  equal(
    condAfterSprint,
    'on',
    prod(
      subscript(input.weapon.refinement, normal_dmgInc_arr, { unit: '%' }),
      input.total.atk
    )
  )
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      normal_dmgInc,
    },
  },
  { normal_dmgInc }
)
