import { objKeyMap, objKeyValMap, range } from '@genshin-optimizer/common/util'
import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  input,
  lookup,
  naught,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'MappaMare' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'InfusionScroll')

const dmgBonus = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
const allDmgInc = subscript(input.weapon.refinement, dmgBonus)
export const eleDmgs = objKeyValMap(allElementKeys, (e) => [
  `${e}_dmg_`,
  lookup(
    condPassive,
    {
      ...objKeyMap(range(1, 2), (i) => prod(allDmgInc, i)),
    },
    naught
  ),
])

export const data = dataObjForWeaponSheet(key, {
  premod: eleDmgs,
})
