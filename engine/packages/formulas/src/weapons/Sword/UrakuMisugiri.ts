import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  infoMut,
  input,
  percent,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'UrakuMisugiri' satisfies WeaponKey

const normal_dmg_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const skill_dmg_arr = [-1, 0.24, 0.3, 0.36, 0.42, 0.48]
const def_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]

export const normal_dmg_ = infoMut(
  subscript(input.weapon.refinement, normal_dmg_arr),
  { path: 'normal_dmg_' }
)

export const skill_dmg_ = infoMut(
  subscript(input.weapon.refinement, skill_dmg_arr),
  { path: 'skill_dmg_' }
)

export const [condTeamGeoPath, condTeamGeo] = cond(key, 'teamGeo')
const teamGeo_mult = 1
export const teamGeo_normal_dmg_ = infoMut(
  equal(condTeamGeo, 'on', prod(percent(teamGeo_mult), normal_dmg_)),
  { path: 'normal_dmg_' }
)

export const teamGeo_skill_dmg_ = infoMut(
  equal(condTeamGeo, 'on', prod(percent(teamGeo_mult), skill_dmg_)),
  { path: 'skill_dmg_' }
)

export const def_ = subscript(input.weapon.refinement, def_arr)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    normal_dmg_: sum(normal_dmg_, teamGeo_normal_dmg_),
    skill_dmg_: sum(skill_dmg_, teamGeo_skill_dmg_),
    def_,
  },
})
