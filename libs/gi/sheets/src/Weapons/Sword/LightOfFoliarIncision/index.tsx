import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condAfterNormalEle,
  condAfterNormalElePath,
  critRate_,
  data,
  key,
  normal_dmgInc,
  skill_dmgInc,
} = weaponFormulas.LightOfFoliarIncision

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [{ node: critRate_ }],
    },
    {
      header: headerTemplate(key, st('conditional')),
      path: condAfterNormalElePath,
      value: condAfterNormalEle,
      name: st('hitOp.normalEle'),
      states: {
        on: {
          fields: [
            {
              node: normal_dmgInc,
            },
            {
              node: skill_dmgInc,
            },
            {
              text: st('triggerQuota'),
              value: 28,
            },
            {
              text: stg('duration'),
              value: 12,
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
