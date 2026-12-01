import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  base_atk_,
  bond_atk,
  condAfterSkill,
  condAfterSkillPath,
  condBond,
  condBondPath,
  data,
  key,
} = weaponFormulas.FinaleOfTheDeep

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('conditional')),
      path: condAfterSkillPath,
      value: condAfterSkill,
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              node: base_atk_,
            },
            {
              text: stg('duration'),
              value: 15,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: 10,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      header: headerTemplate(key, st('conditional')),
      path: condBondPath,
      value: condBond,
      name: trm('bondCondName'),
      states: {
        on: {
          fields: [
            {
              node: bond_atk,
            },
            {
              text: stg('duration'),
              value: 15,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
