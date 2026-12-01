import type { WeaponKey } from '@genshin-optimizer/gi/consts'
import {
  equal,
  input,
  min,
  percent,
  prod,
  subscript,
  sum,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForWeaponSheet } from '../dataUtil'

export const key = 'FinaleOfTheDeep' satisfies WeaponKey

const atk_arr = [-1, 0.12, 0.15, 0.18, 0.21, 0.24]
const bond_atkArr = [-1, 0.024, 0.03, 0.036, 0.042, 0.048]
const bond_maxAtkArr = [-1, 150, 187.5, 225, 262.5, 300]

export const [condAfterSkillPath, condAfterSkill] = cond(key, 'afterSkill')
export const base_atk_ = equal(
  condAfterSkill,
  'on',
  subscript(input.weapon.refinement, atk_arr)
)

const hpConsumed = prod(percent(0.25), input.total.hp)
export const [condBondPath, condBond] = cond(key, 'bond')
const bond_maxAtk = subscript(input.weapon.refinement, bond_maxAtkArr)
// (the rotation's 'max': a kit's own Bond of Life cleared, worth the cap: Clorinde's, Arlecchino's)
export const bond_atk = equal(
  input.weapon.key,
  key,
  sum(
    equal(
      condBond,
      'on',
      min(
        prod(
          hpConsumed,
          subscript(input.weapon.refinement, bond_atkArr, { unit: '%' })
        ),
        bond_maxAtk
      )
    ),
    equal(condBond, 'max', bond_maxAtk)
  )
)

export const data = dataObjForWeaponSheet(
  key,
  {
    premod: {
      atk_: base_atk_,
      atk: bond_atk,
    },
  },
  { bond_atk }
)
