import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { input, subscript } from '@genshin-optimizer/gi/wr'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SharpshootersOath' satisfies WeaponKey

const weakspotDMG_s = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]
export const weakspotDMG_ = subscript(input.weapon.refinement, weakspotDMG_s)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    weakspotDMG_,
  },
})
