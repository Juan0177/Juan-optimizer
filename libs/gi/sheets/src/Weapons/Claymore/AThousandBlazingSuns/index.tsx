import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { equal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atk1_,
  atk2_,
  condNightsoul,
  condNightsoulPath,
  condPassive,
  condPassivePath,
  critDMG1_,
  critDMG2_,
  data,
  key,
} = weaponFormulas.AThousandBlazingSuns

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('conditional')),
      name: st('afterUse.skillOrBurst'),
      states: {
        on: {
          fields: [
            {
              node: critDMG1_,
            },
            {
              node: atk1_,
            },
            {
              text: stg('duration'),
              value: 6,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      value: condNightsoul,
      path: condNightsoulPath,
      header: headerTemplate(key, st('conditional')),
      canShow: equal(condPassive, 'on', 1),
      name: st('nightsoul.blessing'),
      states: {
        on: {
          fields: [
            {
              node: critDMG2_,
            },
            {
              node: atk2_,
            },
            {
              text: stg('duration'),
              value: 6,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
