import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { input, lookup, naught, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FadingTwilight' satisfies WeaponKey

export const [condStatePath, condState] = cond(key, 'state')
export const state_dmg_dict = {
  evengleam: subscript(
    input.weapon.refinement,
    [-1, 0.06, 0.075, 0.09, 0.105, 0.12]
  ),
  afterglow: subscript(
    input.weapon.refinement,
    [-1, 0.1, 0.125, 0.15, 0.175, 0.2]
  ),
  dawnblaze: subscript(
    input.weapon.refinement,
    [-1, 0.14, 0.175, 0.21, 0.245, 0.28]
  ),
}
export const state_dmg_ = lookup(condState, state_dmg_dict, naught)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    all_dmg_: state_dmg_,
  },
})
