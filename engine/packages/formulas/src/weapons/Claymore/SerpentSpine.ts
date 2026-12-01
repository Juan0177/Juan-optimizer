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

export const key = 'SerpentSpine' satisfies WeaponKey

const all_dmg_s = [-1, 0.06, 0.07, 0.08, 0.09, 0.1]

export const [condPassivePath, condPassive] = cond(key, 'Wavesplitter')
const all_dmg_ = subscript(input.weapon.refinement, all_dmg_s, { unit: '%' })
export const all_dmg_stack = lookup(
  condPassive,
  {
    ...objKeyMap(range(1, 5), (i) => prod(all_dmg_, i)),
  },
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    all_dmg_: all_dmg_stack,
  },
})
