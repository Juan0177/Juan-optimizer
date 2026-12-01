import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  compareEq,
  equal,
  input,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'ReliquaryOfTruth' satisfies WeaponKey

const critRate_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
const eleMasArr = [-1, 80, 100, 120, 140, 160]
const critDMG_arr = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]
const boost = 1.5

export const critRate_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, critRate_arr)
)

export const [condAfterSkillPath, condAfterSkill] = cond(key, 'afterSkill')
export const [condAfterLunarBloomPath, condAfterLunarBloom] = cond(
  key,
  'afterLunarBloom'
)
export const afterSkillEleMas = equal(
  condAfterSkill,
  'on',
  compareEq(
    condAfterLunarBloom,
    'on',
    prod(percent(boost), subscript(input.weapon.refinement, eleMasArr)),
    subscript(input.weapon.refinement, eleMasArr)
  )
)

export const afterLunarBloomCritDMG_ = equal(
  condAfterLunarBloom,
  'on',
  compareEq(
    condAfterSkill,
    'on',
    prod(percent(boost), subscript(input.weapon.refinement, critDMG_arr)),
    subscript(input.weapon.refinement, critDMG_arr)
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    critRate_,
    eleMas: afterSkillEleMas,
    critDMG_: afterLunarBloomCritDMG_,
  },
})
