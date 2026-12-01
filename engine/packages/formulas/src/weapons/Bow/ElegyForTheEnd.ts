import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equalStr, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'ElegyForTheEnd' satisfies WeaponKey
const eleMasInc = [-1, 60, 75, 90, 105, 120]
const eleMasInc2 = [-1, 100, 125, 150, 175, 200]
const atk_s = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]

export const [condPath, condNode] = cond(key, 'ThePartingRefrain')
export const eleMas = subscript(input.weapon.refinement, eleMasInc, {
  path: 'eleMas',
})
export const [eleMas2, eleMas2Inactive] = nonStackBuff(
  'millenialelemas',
  'eleMas',
  subscript(input.weapon.refinement, eleMasInc2)
)

const nonstackWrite = equalStr(condNode, 'on', input.charKey)
export const [atk_, atk_inactive] = nonStackBuff(
  'millenialatk',
  'atk_',
  subscript(input.weapon.refinement, atk_s)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas,
  },
  teamBuff: {
    premod: {
      atk_,
      eleMas: eleMas2,
    },
    nonStacking: {
      millenialatk: nonstackWrite,
      millenialelemas: nonstackWrite,
    },
  },
})
