import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condSkill, condSkillPath, data, key, skill_atk_, skill_eleMas } =
  weaponFormulas.ClashOfKings

const sheet: IWeaponSheet = {
  document: [
    {
      value: condSkill,
      path: condSkillPath,
      header: headerTemplate(key, st('conditional')),
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              node: skill_atk_,
            },
            {
              node: skill_eleMas,
            },
            {
              text: stg('duration'),
              value: 6,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: 12,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
