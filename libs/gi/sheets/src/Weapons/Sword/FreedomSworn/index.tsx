import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atk_,
  atk_inactive,
  charged_dmg_,
  charged_dmg_inactive,
  condPassive,
  condPassivePath,
  data,
  dmg_,
  key,
  normal_dmg_,
  normal_dmg_inactive,
  plunging_dmg_,
  plunging_dmg_inactive,
} = weaponFormulas.FreedomSworn

const [, trm] = trans('weapon', key)
const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [{ node: dmg_ }],
    },
    {
      value: condPassive,
      path: condPassivePath,
      teamBuff: true,
      header: headerTemplate(key, st('conditional')),
      name: trm('sigilsConsumed'),
      states: {
        on: {
          fields: [
            {
              node: normal_dmg_,
            },
            {
              node: normal_dmg_inactive,
            },
            {
              node: charged_dmg_,
            },
            {
              node: charged_dmg_inactive,
            },
            {
              node: plunging_dmg_,
            },
            {
              node: plunging_dmg_inactive,
            },
            {
              node: atk_,
            },
            {
              node: atk_inactive,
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
  ],
}
export default new WeaponSheet(sheet, data)
