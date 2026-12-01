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

export const key = 'MakhairaAquamarine' satisfies WeaponKey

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
// Every other party member, on the field or not (kqmsim aquamarine.go): not by the active member,
// which the rotation sets to the member on the field for each attack
const teamAtk = unequal(input.charKey, target.charKey, teamAtkDisp)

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
