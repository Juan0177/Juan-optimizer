import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { input, subscript } from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'TheCatch' satisfies WeaponKey

const burstDmgSrc_ = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const burstCritSrc_ = [-1, 0.06, 0.075, 0.09, 0.105, 0.12]
export const burst_dmg_ = subscript(input.weapon.refinement, burstDmgSrc_)
export const burst_critRate_ = subscript(input.weapon.refinement, burstCritSrc_)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    burst_dmg_,
    burst_critRate_,
  },
})
