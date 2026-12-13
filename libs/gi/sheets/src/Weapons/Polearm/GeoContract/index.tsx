import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condContract,
  condContractPath,
  contract_all_dmg_,
  contract_team_dmg_disp,
  data,
  duration,
  key,
} = weaponFormulas.GeoContract

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('conditional')),
      path: condContractPath,
      value: condContract,
      teamBuff: true,
      name: st('creatingShield'),
      states: {
        on: {
          fields: [
            { node: contract_all_dmg_ },
            { node: contract_team_dmg_disp },
            { text: stg('duration'), value: duration, unit: 's' },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
