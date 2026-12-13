import { objKeyMap } from '@genshin-optimizer/common/util'
import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  infoMut,
  input,
  subscript,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet, wielderFrom } from '../dataUtil'

// 7.4 beta polearm (13518); key and name are provisional
export const key = 'AdeptalMelody' satisfies WeaponKey

const atk_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const ele_dmg_arr = [-1, 0.2, 0.27, 0.34, 0.41, 0.48]
export const energy = 2
export const melodyDuration = 20
export const cadenceDuration = 4
export const cadenceCd = 2

const liyue = wielderFrom('liyue')

export const [condMelodyPath, condMelody] = cond(key, 'melody')
export const melody_atk_ = equal(
  condMelody,
  'on',
  subscript(input.weapon.refinement, atk_arr)
)
// (the wielder from Liyue: nearby party members get 100% of both)
export const melody_team_atk_disp = infoMut(
  equal(liyue, 1, { ...melody_atk_ }),
  { path: 'atk_', isTeamBuff: true }
)
const melody_team_atk_ = unequal(
  target.charKey,
  input.charKey,
  melody_team_atk_disp
)

export const [condCadencePath, condCadence] = cond(key, 'cadence')
const cadence_dmg_ = equal(
  condCadence,
  'on',
  subscript(input.weapon.refinement, ele_dmg_arr)
)
const eleDmgKeys = allElementKeys.map((ele) => `${ele}_dmg_` as const)
export const cadence_ele_dmg_ = objKeyMap(eleDmgKeys, (path) =>
  infoMut({ ...cadence_dmg_ }, { path })
)
export const cadence_team_ele_dmg_disp = objKeyMap(eleDmgKeys, (path) =>
  infoMut(equal(liyue, 1, cadence_dmg_), { path, isTeamBuff: true })
)
const cadence_team_ele_dmg_ = objKeyMap(eleDmgKeys, (path) =>
  unequal(target.charKey, input.charKey, cadence_team_ele_dmg_disp[path])
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: melody_atk_,
    ...cadence_ele_dmg_,
  },
  teamBuff: {
    premod: {
      atk_: melody_team_atk_,
      ...cadence_team_ele_dmg_,
    },
  },
})
