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

export const key = 'Moonpiercer' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
const atk_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const nonstackWrite = equalStr(condPassive, 'on', input.charKey)
export const [atk_disp, atk_dispInactive] = nonStackBuff(
  'leafRev',
  'atk_',
  subscript(input.weapon.refinement, atk_arr, { unit: '%' })
)
const atk_ = equal(input.activeCharKey, target.charKey, atk_disp)
export const data = dataObjForWeaponSheet(key, {
  teamBuff: {
    premod: {
      atk_,
    },
    nonStacking: {
      leafRev: nonstackWrite,
    },
  },
})
infoMut(atk_disp, { path: 'atk_' })
