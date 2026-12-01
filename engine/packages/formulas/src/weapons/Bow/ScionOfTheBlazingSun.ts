import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, prod, subscript } from '@genshin-optimizer/gi/wr'
import { customDmgNode } from '../../characters/dataUtil'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'ScionOfTheBlazingSun' satisfies WeaponKey

const dmgArr = [-1, 0.6, 0.75, 0.9, 1.05, 1.2]
const charged_dmg_arr = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]

export const dmg = customDmgNode(
  prod(
    subscript(input.weapon.refinement, dmgArr, { unit: '%' }),
    input.total.atk
  ),
  'elemental'
)
export const [condAfterHitPath, condAfterHit] = cond(key, 'afterHit')
export const charged_dmg_ = equal(
  condAfterHit,
  'on',
  subscript(input.weapon.refinement, charged_dmg_arr)
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      charged_dmg_,
    },
  },
  { dmg }
)
