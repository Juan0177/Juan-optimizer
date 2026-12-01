import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  afterSkill_all_ele_dmg_map,
  bond_all_ele_dmg_map,
  condAfterSkill,
  condAfterSkillPath,
  condBond,
  condBondPath,
  data,
  key,
} = weaponFormulas.FlowingPurity

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('conditional')),
      path: condAfterSkillPath,
      value: condAfterSkill,
      name: st('hitOp.skill'),
      states: {
        on: {
          fields: [
            ...Object.values(afterSkill_all_ele_dmg_map).map((node) => ({
              node,
            })),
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
            ...Object.values(bond_all_ele_dmg_map).map((node) => ({
              node,
            })),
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
