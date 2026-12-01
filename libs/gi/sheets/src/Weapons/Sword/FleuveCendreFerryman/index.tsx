import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condAfterSkill,
  condAfterSkillPath,
  data,
  enerRech_,
  key,
  skill_critRate_,
} = weaponFormulas.FleuveCendreFerryman

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [{ node: skill_critRate_ }],
    },
    {
      header: headerTemplate(key, st('conditional')),
      value: condAfterSkill,
      path: condAfterSkillPath,
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              node: enerRech_,
            },
            {
              text: stg('duration'),
              value: 5,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
