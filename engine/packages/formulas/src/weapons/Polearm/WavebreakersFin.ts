import { range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  min,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'WavebreakersFin' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'WatatsumiWavewalker')
export const energyRange = range(4, 36).map((i) => i * 10)
const ratio = [-1, 0.0012, 0.0015, 0.0018, 0.0021, 0.0024]
const max = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]
export const burst_dmg_ = lookup(
  condPassive,
  Object.fromEntries(
    energyRange.map((i) => [
      i,
      min(
        prod(subscript(input.weapon.refinement, ratio, { unit: '%' }), i),
        subscript(input.weapon.refinement, max, { unit: '%' })
      ),
    ])
  ),
  naught
)
export const data = dataObjForWeaponSheet(key, {
  premod: {
    burst_dmg_,
  },
})
