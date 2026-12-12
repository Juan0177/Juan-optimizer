import { objKeyMap } from '@genshin-optimizer/common/util'
import { allElementKeys, type WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  infoMut,
  input,
  min,
  percent,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { maxHpShare } from '../../runShares'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FlowingPurity' satisfies WeaponKey

const all_ele_dmg_arr = [-1, 0.08, 0.1, 0.12, 0.14, 0.16]
const bond_all_ele_dmg_arr = [-1, 0.02, 0.025, 0.03, 0.035, 0.04]
const bond_max_ele_dmg_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]

export const [condAfterSkillPath, condAfterSkill] = cond(key, 'afterSkill')
const base_ele_dmg_ = equal(
  condAfterSkill,
  'on',
  subscript(input.weapon.refinement, all_ele_dmg_arr)
)
const allEleNoPhysDmgKeys = allElementKeys.map((ele) => `${ele}_dmg_`)
export const afterSkill_all_ele_dmg_map = objKeyMap(
  allEleNoPhysDmgKeys,
  (ele_dmg_) => infoMut({ ...base_ele_dmg_ }, { path: ele_dmg_ })
)

const hpConsumed = prod(percent(0.24), input.total.hp)
export const [condBondPath, condBond] = cond(key, 'bond')
const bond_per_1000 = subscript(input.weapon.refinement, bond_all_ele_dmg_arr, {
  unit: '%',
})
const bond_max = subscript(input.weapon.refinement, bond_max_ele_dmg_arr, {
  unit: '%',
})
// (the rotation's '5' … '95': the Bond of Life cleared as a share of Max HP; 'max': all of it or
// more, worth the cap)
const bond_all_ele_dmg_ = equal(
  input.weapon.key,
  key,
  sum(
    equal(
      condBond,
      'on',
      min(prod(bond_per_1000, prod(hpConsumed, percent(1 / 1000))), bond_max)
    ),
    min(
      prod(
        bond_per_1000,
        prod(maxHpShare(condBond), input.total.hp, percent(1 / 1000))
      ),
      bond_max
    ),
    equal(condBond, 'max', bond_max)
  )
)
export const bond_all_ele_dmg_map = objKeyMap(allEleNoPhysDmgKeys, (ele_dmg_) =>
  infoMut({ ...bond_all_ele_dmg_ }, { path: ele_dmg_ })
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      ...objKeyMap(allEleNoPhysDmgKeys, (ele_dmg_) =>
        sum(
          afterSkill_all_ele_dmg_map[ele_dmg_],
          bond_all_ele_dmg_map[ele_dmg_]
        )
      ),
    },
  },
  bond_all_ele_dmg_map
)
