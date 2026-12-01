import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'EtherlightSpindlelute' satisfies WeaponKey

const eleMasArr = [-1, 100, 125, 150, 175, 200]

export const [condPassivePath, condPassive] = cond(key, 'condPassive')
export const eleMas = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, eleMasArr)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas,
  },
})
