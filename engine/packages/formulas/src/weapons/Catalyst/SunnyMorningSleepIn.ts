import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, input, subscript, sum } from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SunnyMorningSleepIn' satisfies WeaponKey

const swirl_eleMasArr = [-1, 120, 150, 180, 210, 240]
export const [condSwirlPath, condSwirl] = cond(key, 'swirl')
export const swirl_eleMas = equal(
  condSwirl,
  'on',
  subscript(input.weapon.refinement, swirl_eleMasArr),
  { path: 'eleMas' }
)

const afterSkill_eleMasArr = [-1, 96, 120, 144, 168, 192]
export const [condAfterSkillPath, condAfterSkill] = cond(key, 'afterSkill')
export const afterSkill_eleMas = equal(
  condAfterSkill,
  'on',
  subscript(input.weapon.refinement, afterSkill_eleMasArr),
  { path: 'eleMas' }
)

const afterBurst_eleMasArr = [-1, 32, 40, 48, 56, 64]
export const [condAfterBurstPath, condAfterBurst] = cond(key, 'afterBurst')
export const afterBurst_eleMas = equal(
  condAfterBurst,
  'on',
  subscript(input.weapon.refinement, afterBurst_eleMasArr),
  { path: 'eleMas' }
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    eleMas: sum(swirl_eleMas, afterSkill_eleMas, afterBurst_eleMas),
  },
})
