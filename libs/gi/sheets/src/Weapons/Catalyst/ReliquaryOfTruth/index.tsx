import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  afterLunarBloomCritDMG_,
  afterSkillEleMas,
  condAfterLunarBloom,
  condAfterLunarBloomPath,
  condAfterSkill,
  condAfterSkillPath,
  critRate_,
  data,
  key,
} = weaponFormulas.ReliquaryOfTruth

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: critRate_,
        },
      ],
    },
    {
      value: condAfterSkill,
      path: condAfterSkillPath,
      header: headerTemplate(key, st('conditional')),
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              node: afterSkillEleMas,
            },
            {
              text: stg('duration'),
              value: 12,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      value: condAfterLunarBloom,
      path: condAfterLunarBloomPath,
      header: headerTemplate(key, st('conditional')),
      name: st('hitOp.lunarbloom'),
      states: {
        on: {
          fields: [
            {
              node: afterLunarBloomCritDMG_,
            },
            {
              text: stg('duration'),
              value: 4,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
