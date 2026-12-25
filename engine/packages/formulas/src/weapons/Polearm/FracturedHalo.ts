import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, equalStr, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FracturedHalo' satisfies WeaponKey

const atk_arr = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]
const lc_dmg_arr = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]

export const [condAfterSkillBurstPath, condAfterSkillBurst] = cond(
  key,
  'afterSkillBurst'
)
export const [condAfterShieldPath, condAfterShield] = cond(key, 'afterShield')

export const afterSkillBurst_atk_ = equal(
  condAfterSkillBurst,
  'on',
  subscript(input.weapon.refinement, atk_arr, { unit: '%' })
)
const nonstackWrite = equalStr(condAfterShield, 'on', input.charKey)
export const [afterShield_lc_dmg_, afterShield_lc_dmg_inactive] = nonStackBuff(
  'fracturedHalo',
  'lunarcharged_dmg_',
  subscript(input.weapon.refinement, lc_dmg_arr, { unit: '%' })
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: afterSkillBurst_atk_,
  },
  teamBuff: {
    premod: {
      lunarcharged_dmg_: afterShield_lc_dmg_,
    },
    nonStacking: {
      fracturedHalo: nonstackWrite,
    },
  },
})
