import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  constant,
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'TheDaybreakChronicles' satisfies WeaponKey

const dmg_arr = [-1, 0.1, 0.125, 0.15, 0.175, 0.2]

export const passiveArr = range(1, 6)
export const bonuses = (['normal', 'skill', 'burst'] as const).map((type) => {
  const [path, value] = cond(key, `${type}Stacks`)
  const node = prod(
    lookup(
      value,
      objKeyMap(passiveArr, (v) => constant(v)),
      naught
    ),
    subscript(input.weapon.refinement, dmg_arr)
  )
  return { type, path, value, node }
})
const [normal_dmg_, skill_dmg_, burst_dmg_] = bonuses.map(({ node }) => node)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    normal_dmg_,
    skill_dmg_,
    burst_dmg_,
  },
})
