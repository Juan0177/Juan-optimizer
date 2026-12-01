import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'OathswornEye' satisfies WeaponKey

const refinementVals = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]

export const [condSkillBurstPath, condSkillBurst] = cond(key, 'faLight')
const refineVal = subscript(input.weapon.refinement, refinementVals)
export const enerRech_ = equal('skillBurst', condSkillBurst, refineVal)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    enerRech_,
  },
})
