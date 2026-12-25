import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  equalStr,
  infoMut,
  input,
  subscript,
  target,
  unequal,
  unequalStr,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'GoldenFrostboundOath' satisfies WeaponKey

const def_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const selfDmg_arr = [-1, 0.4, 0.5, 0.6, 0.7, 0.8]
const teamDmg_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]

export const base_def_ = subscript(input.weapon.refinement, def_arr)

export const [condSkillOrLcPath, condSkillOrLc] = cond(key, 'skillOrLc')
export const self_geo_dmg_ = equal(
  condSkillOrLc,
  'on',
  subscript(input.weapon.refinement, selfDmg_arr)
)
export const self_lunarcrystallize_dmg_ = { ...self_geo_dmg_ }

export const [condMoondriftPath, condMoondrift] = cond(key, 'moondrift')
export const team_geo_dmg_disp = equal(
  condSkillOrLc,
  'on',
  equal(condMoondrift, 'on', subscript(input.weapon.refinement, teamDmg_arr))
)
// (whose Mischief counts is the receiver's: a wielder never gives itself any)
const nonstackWrite = unequalStr(
  input.charKey,
  target.charKey,
  equalStr(condSkillOrLc, 'on', equalStr(condMoondrift, 'on', input.charKey))
)
export const team_geo_dmg_ = unequal(
  input.charKey,
  target.charKey,
  equal(target.nonStacking.frostFaeMischief, input.charKey, team_geo_dmg_disp)
)
export const team_lunarcrystallize_dmg_ = { ...team_geo_dmg_ }

export const data = dataObjForWeaponSheet(key, {
  premod: {
    def_: base_def_,
    geo_dmg_: self_geo_dmg_,
    lunarcrystallize_dmg_: self_lunarcrystallize_dmg_,
  },
  teamBuff: {
    premod: {
      geo_dmg_: team_geo_dmg_,
      lunarcrystallize_dmg_: team_lunarcrystallize_dmg_,
    },
    nonStacking: {
      frostFaeMischief: nonstackWrite,
    },
  },
})
infoMut(team_geo_dmg_disp, team_geo_dmg_.info!)
