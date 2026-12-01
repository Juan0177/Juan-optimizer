import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atk_,
  condDawn,
  condDawnPath,
  condTwilight,
  condTwilightPath,
  data,
  dawn_plunging_critDMG_,
  key,
  twilight_plunging_critDMG_,
} = weaponFormulas.VividNotions

const [, trm] = trans('weapon', key)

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
      path: condDawnPath,
      value: condDawn,
      name: trm('dawn'),
      states: {
        on: {
          fields: [
            {
              node: dawn_plunging_critDMG_,
            },
            {
              text: stg('duration'),
              value: 15,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      header: headerTemplate(key, st('conditional')),
      path: condTwilightPath,
      value: condTwilight,
      name: trm('twilight'),
      states: {
        on: {
          fields: [
            {
              node: twilight_plunging_critDMG_,
            },
            {
              text: stg('duration'),
              value: 15,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
