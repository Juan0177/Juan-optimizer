import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  infoMut,
  input,
  lookup,
  naught,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'MoonweaversDawn' satisfies WeaponKey

const burst_dmg_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const highEnergyBurst_dmg_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const lowEnergyBurst_dmg_arr = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]

export const [condEnergyPath, condEnergy] = cond(key, 'energy')

export const burst_dmg_ = infoMut(
  equal(
    input.weapon.key,
    key,
    subscript(input.weapon.refinement, burst_dmg_arr, { unit: '%' })
  ),
  { path: 'burst_dmg_' }
)
export const energyBurst_dmg_ = infoMut(
  lookup(
    condEnergy,
    {
      '60': subscript(input.weapon.refinement, highEnergyBurst_dmg_arr),
      '40': subscript(input.weapon.refinement, lowEnergyBurst_dmg_arr),
    },
    naught
  ),
  { path: 'burst_dmg_' }
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    burst_dmg_: sum(burst_dmg_, energyBurst_dmg_),
  },
})
