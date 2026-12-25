import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  percent,
  prod,
  subscript,
  sum,
  tally,
  target,
  unequal,
  unequalStr,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'AthameArtis' satisfies WeaponKey

const burstCritDmg_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const self_atk_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]
const team_atk_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]

export const burstCritDMG_disp = equal(
  input.weapon.key,
  key,
  subscript(input.weapon.refinement, burstCritDmg_arr)
)
const burstCritDMG_ = equal(input.hit.move, 'burst', burstCritDMG_disp)

export const [condBurstHitPath, condBurstHit] = cond(key, 'burstHit')
export const burstHit_selfAtk_ = infoMut(
  equal(condBurstHit, 'on', subscript(input.weapon.refinement, self_atk_arr)),
  { path: 'atk_' }
)
export const burstHit_teamAtk_disp = infoMut(
  equal(condBurstHit, 'on', subscript(input.weapon.refinement, team_atk_arr)),
  { path: 'atk_', isTeamBuff: true }
)
// (whose bonus counts is the receiver's: a wielder never gives itself the team one)
const nonstackWrite = unequalStr(
  input.charKey,
  target.charKey,
  equalStr(condBurstHit, 'on', input.charKey)
)
const burstHit_teamAtk_ = equal(
  input.activeCharKey,
  target.charKey,
  unequal(
    input.activeCharKey,
    input.charKey,
    equal(target.nonStacking.athame, input.charKey, burstHit_teamAtk_disp)
  )
)

export const hexerei_selfAtk_ = infoMut(
  greaterEq(tally.hexerei, 2, prod(percent(0.75), burstHit_selfAtk_)),
  { path: 'atk_' }
)
export const hexerei_teamAtk_disp = infoMut(
  greaterEq(tally.hexerei, 2, prod(percent(0.75), burstHit_teamAtk_disp)),
  { path: 'atk_', isTeamBuff: true }
)
const hexerei_teamAtk_ = equal(
  input.activeCharKey,
  target.charKey,
  unequal(
    input.activeCharKey,
    input.charKey,
    equal(target.nonStacking.athame, input.charKey, hexerei_teamAtk_disp)
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    critDMG_: burstCritDMG_,
    atk_: sum(burstHit_selfAtk_, hexerei_selfAtk_),
  },
  teamBuff: {
    premod: {
      atk_: sum(burstHit_teamAtk_, hexerei_teamAtk_),
    },
    nonStacking: {
      athame: nonstackWrite,
    },
  },
})
