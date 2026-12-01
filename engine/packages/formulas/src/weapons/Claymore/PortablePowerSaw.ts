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

export const key = 'PortablePowerSaw' satisfies WeaponKey

const eleMasArr = [-1, 40, 50, 60, 70, 80]

export const [condSymbolsConsumedPath, condSymbolsConsumed] = cond(
  key,
  'symbolsConsumed'
)
export const symbolsConsumedArr = range(1, 3)
export const eleMas = lookup(
  condSymbolsConsumed,
  objKeyMap(symbolsConsumedArr, (symbol) =>
    prod(symbol, subscript(input.weapon.refinement, eleMasArr, { unit: '%' }))
  ),
  naught
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas,
  },
})
