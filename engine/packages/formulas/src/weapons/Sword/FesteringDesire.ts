import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { input, subscript } from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FesteringDesire' satisfies WeaponKey

const skill_dmgInc = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const skill_critInc = [-1, 0.06, 0.075, 0.09, 0.105, 0.12]
export const skill_dmg_ = subscript(input.weapon.refinement, skill_dmgInc, {
  unit: '%',
})
export const skill_critRate_ = subscript(
  input.weapon.refinement,
  skill_critInc,
  {
    unit: '%',
  }
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    skill_dmg_,
    skill_critRate_,
  },
})
