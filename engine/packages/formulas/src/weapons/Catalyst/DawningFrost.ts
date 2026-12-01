import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, infoMut, input, subscript, sum } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'DawningFrost' satisfies WeaponKey

const charged_eleMasArr = [-1, 72, 90, 108, 126, 144]
const skill_eleMasArr = [-1, 48, 60, 72, 84, 96]

export const [condChargedHitPath, condChargedHit] = cond(key, 'chargedHit')
export const [condSkillHitPath, condSkillHit] = cond(key, 'skillHit')
export const charged_eleMas = infoMut(
  equal(
    'on',
    condChargedHit,
    subscript(input.weapon.refinement, charged_eleMasArr)
  ),
  { path: 'eleMas' }
)
export const skill_eleMas = infoMut(
  equal(
    'on',
    condSkillHit,
    subscript(input.weapon.refinement, skill_eleMasArr)
  ),
  { path: 'eleMas' }
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas: sum(charged_eleMas, skill_eleMas),
  },
})
