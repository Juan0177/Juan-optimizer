import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { input, lookup, naught, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'PolarStar' satisfies WeaponKey
const eleSrc = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
const ashenStack1 = [-1, 0.1, 0.125, 0.15, 0.175, 0.2]
const ashenStack2 = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const ashenStack3 = [-1, 0.3, 0.375, 0.45, 0.525, 0.6]
const ashenStack4 = [-1, 0.48, 0.6, 0.72, 0.84, 0.96]

export const [condPassivePath, condPassive] = cond(key, 'GoldenMajesty')

export const skill_dmg_ = subscript(input.weapon.refinement, eleSrc)
export const burst_dmg_ = subscript(input.weapon.refinement, eleSrc)
export const atk_ = lookup(
  condPassive,
  {
    '1': subscript(input.weapon.refinement, ashenStack1),
    '2': subscript(input.weapon.refinement, ashenStack2),
    '3': subscript(input.weapon.refinement, ashenStack3),
    '4': subscript(input.weapon.refinement, ashenStack4),
  },
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    skill_dmg_,
    burst_dmg_,
    atk_,
  },
})
