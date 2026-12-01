import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condPassive,
  condPassivePath,
  data,
  key,
  plunging_dmg_,
  plunging_dmg_inactive,
} = weaponFormulas.CranesEchoingCall

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('conditional')),
      name: st('hitOp.plunging'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: plunging_dmg_,
            },
            {
              node: plunging_dmg_inactive,
            },
            {
              text: stg('duration'),
              value: 20,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
