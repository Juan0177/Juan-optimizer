import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condAfterOtherSkill,
  condAfterOtherSkillPath,
  data,
  key,
  skill_dmg_,
  skill_dmg_2,
} = weaponFormulas.MountainBracingBolt

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: skill_dmg_,
        },
      ],
    },
    {
      value: condAfterOtherSkill,
      path: condAfterOtherSkillPath,
      header: headerTemplate(key, st('conditional')),
      name: st('otherTeamAfterUse.skill'),
      states: {
        on: {
          fields: [
            {
              node: skill_dmg_2,
            },
            {
              text: stg('duration'),
              value: 8,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
