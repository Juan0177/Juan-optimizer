import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  input,
  percent,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'AThousandBlazingSuns' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
export const [condNightsoulPath, condNightsoul] = cond(key, 'nightsoul')

const critDMG_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const atk_arr = [-1, 0.28, 0.35, 0.42, 0.49, 0.56]
const nsFactor = percent(0.75)

const base_critDMG_ = subscript(input.weapon.refinement, critDMG_arr, {
  unit: '%',
})
export const critDMG1_ = equal(condPassive, 'on', base_critDMG_, {
  path: 'critDMG_',
})
export const critDMG2_ = equal(
  condPassive,
  'on',
  equal(condNightsoul, 'on', prod(base_critDMG_, nsFactor)),
  { path: 'critDMG_' }
)
const base_atk_ = subscript(input.weapon.refinement, atk_arr, { unit: '%' })
export const atk1_ = equal(condPassive, 'on', base_atk_, { path: 'atk_' })
export const atk2_ = equal(
  condPassive,
  'on',
  equal(condNightsoul, 'on', prod(base_atk_, nsFactor)),
  { path: 'atk_' }
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    critDMG_: sum(critDMG1_, critDMG2_),
    atk_: sum(atk1_, atk2_),
  },
})
