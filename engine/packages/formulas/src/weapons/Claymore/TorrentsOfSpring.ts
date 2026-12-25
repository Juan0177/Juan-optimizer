import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  equalStr,
  infoMut,
  input,
  lookup,
  naught,
  prod,
  subscript,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond, nonStackBuff } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

// 7.3 beta weapon
export const key = 'TorrentsOfSpring' satisfies WeaponKey

const atk_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const stellarconduct_dmg_arr = [-1, 0.2, 0.25, 0.3, 0.35, 0.4]

export const base_atk_ = infoMut(subscript(input.weapon.refinement, atk_arr), {
  path: 'atk_',
})

// "Royal Decree" (15s, after the wielder's Electro attacks hit; also works off-field); its order is
// "Complete" once the wielder's Stellar-Conduct attacks hit or it triggers a Stellar-Conduct reaction
// (beta 7.2.53), which doubles both effects.
export const [condDecreePath, condDecree] = cond(key, 'royalDecree')
export const complete_atk_ = infoMut(
  equal(condDecree, 'complete', subscript(input.weapon.refinement, atk_arr)),
  { path: 'atk_' }
)
export const decree_stellarconduct_dmg_disp = infoMut(
  lookup(
    condDecree,
    {
      decree: subscript(input.weapon.refinement, stellarconduct_dmg_arr, {
        unit: '%',
      }),
      complete: prod(
        2,
        subscript(input.weapon.refinement, stellarconduct_dmg_arr, {
          unit: '%',
        })
      ),
    },
    naught
  ),
  { path: 'stellarconduct_dmg_', isTeamBuff: true }
)
// Stellar-Conduct DMG dealt by the active (on-field) character, the wielder included
// (one order counts on them, and one completed order's extra)
const decree_dmg_ = subscript(input.weapon.refinement, stellarconduct_dmg_arr, {
  unit: '%',
})
const decree_stellarconduct_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  sum(
    nonStackBuff('decree', 'stellarconduct_dmg_', decree_dmg_)[0],
    nonStackBuff('decreeComplete', 'stellarconduct_dmg_', decree_dmg_)[0]
  )
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    atk_: sum(base_atk_, complete_atk_),
  },
  teamBuff: {
    premod: {
      stellarconduct_dmg_: decree_stellarconduct_dmg_,
    },
    nonStacking: {
      decree: lookup(
        condDecree,
        { decree: input.charKey, complete: input.charKey },
        undefined
      ),
      decreeComplete: equalStr(condDecree, 'complete', input.charKey),
    },
  },
})
