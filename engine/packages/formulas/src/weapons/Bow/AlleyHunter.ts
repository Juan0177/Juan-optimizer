import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'AlleyHunter' satisfies WeaponKey
const dmgInc = [-1, 0.02, 0.025, 0.03, 0.035, 0.04]

export const [condPassivePath, condPassive] = cond(key, 'OppidanAmbush')
export const all_dmg_ = lookup(
  condPassive,
  {
    ...objKeyMap(range(1, 10), (i) =>
      prod(subscript(input.weapon.refinement, dmgInc), i)
    ),
  },
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    all_dmg_,
  },
})
