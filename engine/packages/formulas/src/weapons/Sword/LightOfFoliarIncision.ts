import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, prod, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'LightOfFoliarIncision' satisfies WeaponKey

const critRate_arr = [-1, 0.04, 0.05, 0.06, 0.07, 0.08]
export const critRate_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, critRate_arr)
)

export const [condAfterNormalElePath, condAfterNormalEle] = cond(
  key,
  'afterNormalEle'
)
const dmgIncArr = [-1, 1.2, 1.5, 1.8, 2.1, 2.4]
export const normal_dmgInc = equal(
  input.weapon.key,
  key,
  equal(
    condAfterNormalEle,
    'on',
    prod(
      subscript(input.weapon.refinement, dmgIncArr, { unit: '%' }),
      input.total.eleMas
    )
  )
)
export const skill_dmgInc = { ...normal_dmgInc }

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      normal_dmgInc,
      skill_dmgInc,
      critRate_,
    },
  },
  {
    normal_dmgInc,
    skill_dmgInc,
  }
)
