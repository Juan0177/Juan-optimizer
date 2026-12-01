import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condShield,
  condShieldPath,
  data,
  eleMas,
  key,
  shield_dmg_disp,
  shield_dmg_dispinactive,
} = weaponFormulas.StarcallersWatch

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: eleMas,
        },
      ],
    },
    {
      header: headerTemplate(key, st('conditional')),
      path: condShieldPath,
      value: condShield,
      teamBuff: true,
      name: st('creatingShield'),
      states: {
        on: {
          fields: [
            {
              node: shield_dmg_disp,
            },
            {
              node: shield_dmg_dispinactive,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
