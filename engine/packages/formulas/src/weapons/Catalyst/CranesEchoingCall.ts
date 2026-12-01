import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equalStr, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'CranesEchoingCall' satisfies WeaponKey

const plunging_dmg_arr = [-1, 0.28, 0.41, 0.54, 0.67, 0.8]

export const [condPassivePath, condPassive] = cond(key, 'passive')
const nonstackWrite = equalStr(condPassive, 'on', input.charKey)
export const [plunging_dmg_, plunging_dmg_inactive] = nonStackBuff(
  'crane',
  'plunging_dmg_',
  subscript(input.weapon.refinement, plunging_dmg_arr, { unit: '%' })
)

export const data = dataObjForWeaponSheet(key, {
  teamBuff: {
    premod: {
      plunging_dmg_,
    },
    nonStacking: {
      crane: nonstackWrite,
    },
  },
})
