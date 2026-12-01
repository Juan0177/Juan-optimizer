import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condAfterBurst,
  condAfterBurstPath,
  condAfterLc,
  condAfterLcPath,
  critDMG_,
  data,
  key,
  lunarcharged_dmg_,
} = weaponFormulas.BloodsoakedRuins

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('conditional')),
      path: condAfterBurstPath,
      value: condAfterBurst,
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            {
              node: lunarcharged_dmg_,
            },
            {
              text: stg('duration'),
              value: 3.5,
              unit: 's',
              fixed: 1,
            },
          ],
        },
      },
    },
    {
      value: condAfterLc,
      path: condAfterLcPath,
      header: headerTemplate(key, st('conditional')),
      name: st('elementalReaction.lunarcharged'),
      states: {
        on: {
          fields: [
            {
              node: critDMG_,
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
