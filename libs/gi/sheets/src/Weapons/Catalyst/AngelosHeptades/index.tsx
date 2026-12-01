import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { greaterEq, infoMut, tally } from '@genshin-optimizer/gi/wr'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atk_,
  condShield,
  condShieldPath,
  data,
  key,
  offFieldHex_dmg_disp,
  offFieldHex_dmg_inactive,
  shield_dmg_disp,
  shield_dmg_inactive,
} = weaponFormulas.AngelosHeptades

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: atk_,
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
              node: shield_dmg_inactive,
            },
            {
              node: infoMut(greaterEq(tally.hexerei, 2, offFieldHex_dmg_disp), {
                path: 'all_dmg_',
                isTeamBuff: true,
              }),
            },
            {
              node: offFieldHex_dmg_inactive,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
