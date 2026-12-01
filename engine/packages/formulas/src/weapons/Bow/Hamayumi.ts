import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript, sum } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'Hamayumi' satisfies WeaponKey

const normal_dmg_s = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const charged_dmg_s = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]

export const normal_dmg = subscript(input.weapon.refinement, normal_dmg_s, {
  path: 'normal_dmg_',
})
export const charged_dmg = subscript(input.weapon.refinement, charged_dmg_s, {
  path: 'charged_dmg_',
})

export const [condPassivePath, condPassive] = cond(key, 'FullDraw')
export const normal_passive = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, normal_dmg_s, { path: 'normal_dmg_' })
)
export const charged_passive = equal(
  condPassive,
  'on',
  subscript(input.weapon.refinement, charged_dmg_s, { path: 'charged_dmg_' })
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    normal_dmg_: sum(normal_dmg, normal_passive),
    charged_dmg_: sum(charged_dmg, charged_passive),
  },
})
