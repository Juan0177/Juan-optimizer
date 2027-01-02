import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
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
  energy,
  energyCd,
  hp_,
  key,
} = weaponFormulas.GeoContract

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [{ node: hp_ }],
    },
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
            { node: infoMut(energy, { name: stg('energyRegen') }) },
            {
              canShow: (data) => data.get(energy).value > 0,
              text: stg('cd'),
              value: energyCd,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
