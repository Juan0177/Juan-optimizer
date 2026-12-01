import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  equalStr,
  infoMut,
  input,
  subscript,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'ForestRegalia' satisfies WeaponKey

export const [condPassivePath, condPassive] = cond(key, 'passive')
const eleMasArr = [-1, 60, 75, 90, 105, 120]
const nonstackWrite = equalStr(condPassive, 'on', input.charKey)
export const [eleMas_disp, eleMas_dispInactive] = nonStackBuff(
  'leafCon',
  'eleMas',
  subscript(input.weapon.refinement, eleMasArr)
)
const eleMas = equal(input.activeCharKey, target.charKey, eleMas_disp)

export const data = dataObjForWeaponSheet(key, {
  teamBuff: {
    premod: {
      eleMas,
    },
    nonStacking: {
      leafCon: nonstackWrite,
    },
  },
})
infoMut(eleMas_disp, { path: 'eleMas' })
