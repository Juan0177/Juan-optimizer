import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  infoMut,
  input,
  min,
  one,
  percent,
  prod,
  subscript,
  sum,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet, wielderFrom } from '../dataUtil'

// 7.4 beta polearm (13519, Goldbound Pact)
export const key = 'GeoContract' satisfies WeaponKey

const hp_arr = [-1, 0.16, 0.2, 0.24, 0.28, 0.32]
const dmgPer1000Hp_arr = [-1, 0.007, 0.009, 0.011, 0.013, 0.015]
const maxDmg_arr = [-1, 0.28, 0.36, 0.44, 0.52, 0.6]
const energy_arr = [-1, 14, 15, 16, 17, 18]
const liyueBonus = 0.5
export const hp_ = subscript(input.weapon.refinement, hp_arr, { unit: '%' })
export const duration = 20
export const energyCd = 18
export const energy = equal(
  wielderFrom('liyue'),
  1,
  subscript(input.weapon.refinement, energy_arr)
)

export const [condContractPath, condContract] = cond(key, 'contract')
// (the wielder from Liyue: the bonus, its cap included, is 50% higher)
const contract_dmg_ = equal(
  condContract,
  'on',
  prod(
    min(
      prod(
        subscript(input.weapon.refinement, dmgPer1000Hp_arr, { unit: '%' }),
        input.total.hp,
        1 / 1000
      ),
      subscript(input.weapon.refinement, maxDmg_arr, { unit: '%' })
    ),
    sum(one, prod(wielderFrom('liyue'), percent(liyueBonus)))
  )
)
export const contract_all_dmg_ = infoMut(
  { ...contract_dmg_ },
  {
    path: 'all_dmg_',
  }
)
export const contract_team_dmg_disp = infoMut(
  { ...contract_dmg_ },
  { path: 'all_dmg_', isTeamBuff: true }
)
const contract_team_dmg_ = equal(
  input.activeCharKey,
  target.charKey,
  unequal(target.charKey, input.charKey, contract_team_dmg_disp)
)

export const data = dataObjForWeaponSheet(key, {
  premod: {
    hp_,
    all_dmg_: contract_all_dmg_,
  },
  teamBuff: {
    premod: {
      all_dmg_: contract_team_dmg_,
    },
  },
})
