import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  active,
  equal,
  equalStr,
  greaterEq,
  inferInfoMut,
  infoMut,
  input,
  mergeData,
  min,
  percent,
  prod,
  subscript,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'AngelosHeptades' satisfies WeaponKey

const atk_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
export const atk_ = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, atk_arr)
)
const dmg_arr = [-1, 0.1, 0.13, 0.16, 0.19, 0.22]
const maxDmg_arr = [-1, 0.26, 0.34, 0.42, 0.5, 0.58]
export const [condShieldPath, condShield] = cond(key, 'shield')
const nonstackWrite = equalStr(condShield, 'on', input.charKey)
const dmg_node = min(
  prod(
    subscript(input.weapon.refinement, dmg_arr, { unit: '%' }),
    input.premod.atk,
    1 / 1000
  ),
  subscript(input.weapon.refinement, maxDmg_arr, { unit: '%' })
)
export const [shield_dmg_disp, shield_dmg_inactive] = nonStackBuff(
  'angelos',
  'all_dmg_',
  dmg_node
)
const shield_dmg_ = equal(input.activeCharKey, target.charKey, shield_dmg_disp)
export const [offFieldHex_dmg_disp, offFieldHex_dmg_inactive] = nonStackBuff(
  'angelos',
  'all_dmg_',
  prod(percent(0.5), dmg_node)
)
// (Hexerei: Secret Rite: with two or more Hexerei members in the party)
const offFieldHex_dmg_ = equal(
  target.flags.isHexerei,
  1,
  greaterEq(
    tally.hexerei,
    2,
    unequal(active.charKey, target.charKey, offFieldHex_dmg_disp)
  )
)

export const data = dataObjForWeaponSheet(
  key,
  mergeData(
    [
      {
        premod: {
          atk_,
        },
        teamBuff: {
          premod: {
            all_dmg_: shield_dmg_,
          },
          nonStacking: {
            angelos: nonstackWrite,
          },
        },
      },
      {
        teamBuff: {
          premod: { all_dmg_: offFieldHex_dmg_ },
        },
      },
    ].map((d) => inferInfoMut(d))
  )
)
infoMut(shield_dmg_disp, { path: 'dmg_', isTeamBuff: true })
