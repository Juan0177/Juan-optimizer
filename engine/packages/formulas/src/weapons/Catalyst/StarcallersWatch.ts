import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  equalStr,
  infoMut,
  input,
  subscript,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'StarcallersWatch' satisfies WeaponKey

const eleMasArr = [-1, 100, 125, 150, 175, 200]
export const eleMas = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, eleMasArr)
)
const dmg_arr = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]
export const [condShieldPath, condShield] = cond(key, 'shield')
const nonstackWrite = equalStr(condShield, 'on', input.charKey)
export const [shield_dmg_disp, shield_dmg_dispinactive] = nonStackBuff(
  'starcaller',
  'all_dmg_',
  subscript(input.weapon.refinement, dmg_arr)
)
const shield_dmg_ = equal(input.activeCharKey, target.charKey, shield_dmg_disp)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas,
  },
  teamBuff: {
    premod: {
      all_dmg_: shield_dmg_,
    },
    nonStacking: {
      starcaller: nonstackWrite,
    },
  },
})
infoMut(shield_dmg_disp, { path: 'all_dmg_', isTeamBuff: true })
