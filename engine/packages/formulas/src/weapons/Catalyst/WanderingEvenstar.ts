import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  infoMut,
  input,
  percent,
  prod,
  subscript,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'WanderingEvenstar' satisfies WeaponKey

const atkArr = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]
export const selfAtk = equal(
  input.weapon.key,
  key,
  prod(
    subscript(input.weapon.refinement, atkArr, { unit: '%' }),
    input.premod.eleMas
  )
)
export const teamAtkDisp = infoMut(
  equal(input.weapon.key, key, prod(percent(0.3), selfAtk)),
  { path: 'atk', isTeamBuff: true }
)
// Apply to non-equipped character
const teamAtk = unequal(input.activeCharKey, input.charKey, teamAtkDisp)

export const data = dataObjForWeaponSheet(
  key,
  {
    total: {
      atk: selfAtk,
    },
    teamBuff: {
      total: {
        atk: teamAtk,
      },
    },
  },
  {
    selfAtk,
    teamAtkDisp,
  }
)
