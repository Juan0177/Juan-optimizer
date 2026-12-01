import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { equal, equalStr, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'SongOfBrokenPines' satisfies WeaponKey

const atk_Src = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const atkTeam_Src = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const atkSPD_Src = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
export const [condPassivePath, condPassive] = cond(key, 'RebelsBannerHymn')
export const atk_ = subscript(input.weapon.refinement, atk_Src, { unit: '%' })

const nonstackWrite = equalStr(condPassive, 'on', input.charKey)
export const [atkTeam_, atkTeam_inactive] = nonStackBuff(
  'millenialatk',
  'atk_',
  subscript(input.weapon.refinement, atkTeam_Src)
)
export const atkSPD_ = equal(
  'on',
  condPassive,
  subscript(input.weapon.refinement, atkSPD_Src)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_,
  },
  teamBuff: {
    premod: {
      atk_: atkTeam_,
      atkSPD_,
    },
    nonStacking: {
      millenialatk: nonstackWrite,
    },
  },
})
