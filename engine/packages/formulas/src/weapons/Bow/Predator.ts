import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  input,
  lookup,
  naught,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'Predator' satisfies WeaponKey

const normalInc = percent(0.1)
const chargedInc = percent(0.1)
export const [condPassivePath, condPassive] = cond(key, 'PressTheAdvantage')
export const normal_dmg_ = lookup(
  condPassive,
  {
    ...objKeyMap(range(1, 2), (i) => prod(normalInc, i)),
  },
  naught
)
export const charged_dmg_ = lookup(
  condPassive,
  {
    ...objKeyMap(range(1, 2), (i) => prod(chargedInc, i)),
  },
  naught
)
// (the wielder's, on or off the field; kqmsim's passive is on unless switched off)
const atk = equal(input.charKey, 'Aloy', 66)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    normal_dmg_,
    charged_dmg_,
    atk,
  },
})
