import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import { equalStr, input, subscript } from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FreedomSworn' satisfies WeaponKey
const data_gen = allStats.weapon.data[key]

export const [condPassivePath, condPassive] = cond(key, 'MillennialMovement')
const autoSrc = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const atk_Src = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const dmg_arr = data_gen.refinementBonus.dmg_
if (!dmg_arr)
  throw new Error(`data_gen.refinementBonus.dmg_ for ${key} was undefined`)
export const dmg_ = subscript(input.weapon.refinement, dmg_arr)

const nonstackWrite = equalStr(condPassive, 'on', input.charKey)
export const [atk_, atk_inactive] = nonStackBuff(
  'millenialatk',
  'atk_',
  subscript(input.weapon.refinement, atk_Src)
)
export const [normal_dmg_, normal_dmg_inactive] = nonStackBuff(
  'millenialncpdmg',
  'normal_dmg_',
  subscript(input.weapon.refinement, autoSrc)
)
export const [charged_dmg_, charged_dmg_inactive] = nonStackBuff(
  'millenialncpdmg',
  'charged_dmg_',
  subscript(input.weapon.refinement, autoSrc)
)
export const [plunging_dmg_, plunging_dmg_inactive] = nonStackBuff(
  'millenialncpdmg',
  'plunging_dmg_',
  subscript(input.weapon.refinement, autoSrc)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    all_dmg_: dmg_,
  },
  teamBuff: {
    premod: {
      atk_,
      normal_dmg_,
      charged_dmg_,
      plunging_dmg_,
    },
    nonStacking: {
      millenialatk: nonstackWrite,
      millenialncpdmg: nonstackWrite,
    },
  },
})
