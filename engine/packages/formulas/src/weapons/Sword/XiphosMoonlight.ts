import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  infoMut,
  input,
  percent,
  prod,
  subscript,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'XiphosMoonlight' satisfies WeaponKey

const enerRech_arr = [-1, 0.00036, 0.00045, 0.00054, 0.00063, 0.00072]
export const selfEnerRech_ = equal(
  input.weapon.key,
  key,
  prod(
    subscript(input.weapon.refinement, enerRech_arr, {
      unit: '%',
      fixed: 3,
    }),
    input.premod.eleMas
  )
)
export const teamEnerRech_disp = infoMut(
  equal(input.weapon.key, key, prod(percent(0.3), selfEnerRech_)),
  { path: 'enerRech_', isTeamBuff: true }
)
// Apply to non-equipped character
const teamEnerRech_ = unequal(input.charKey, target.charKey, teamEnerRech_disp)

export const data = dataObjForWeaponSheet(
  key,
  {
    total: {
      enerRech_: selfEnerRech_,
    },
    teamBuff: {
      total: {
        enerRech_: teamEnerRech_,
      },
    },
  },
  {
    selfEnerRech_,
    teamEnerRech_disp,
  }
)
