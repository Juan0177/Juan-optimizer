import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { input, lookup, naught, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'ThunderingPulse' satisfies WeaponKey

const atkSrc = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const naStack1 = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
const naStack2 = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]
const naStack3 = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]

export const [condPassivePath, condPassive] = cond(key, 'RuleByThunder')
export const atk_ = subscript(input.weapon.refinement, atkSrc)
export const normal_dmg_ = lookup(
  condPassive,
  {
    '1': subscript(input.weapon.refinement, naStack1),
    '2': subscript(input.weapon.refinement, naStack2),
    '3': subscript(input.weapon.refinement, naStack3),
  },
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
    normal_dmg_,
  },
})
