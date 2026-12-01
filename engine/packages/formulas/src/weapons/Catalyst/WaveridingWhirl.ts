import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  input,
  min,
  prod,
  subscript,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'WaveridingWhirl' satisfies WeaponKey

const hpArr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const hpPerTeammateArr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]

export const [condPassivePath, condPassive] = cond(key, 'passive')
export const hp_ = equal(
  'on',
  condPassive,
  sum(
    subscript(input.weapon.refinement, hpArr, { unit: '%' }),
    prod(
      subscript(input.weapon.refinement, hpPerTeammateArr, { unit: '%' }),
      min(tally.hydro, 2)
    )
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    hp_,
  },
})
