import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  all_ele_dmg_map,
  atk_,
  condAffectedOther,
  condAffectedOtherPath,
  condAffectedPyro,
  condAffectedPyroPath,
  data,
  key,
} = weaponFormulas.TalkingStick

const [, trm] = trans('weapon', key)
const sheet: IWeaponSheet = {
  document: [
    {
      value: condAffectedPyro,
      path: condAffectedPyroPath,
      header: headerTemplate(key, st('conditional')),
      name: trm('condName.atk_'),
      states: {
        on: {
          fields: [
            {
              node: atk_,
            },
            {
              text: stg('duration'),
              value: 15,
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
    {
      value: condAffectedOther,
      path: condAffectedOtherPath,
      header: headerTemplate(key, st('conditional')),
      name: trm('condName.dmg_'),
      states: {
        on: {
          fields: [
            ...Object.values(all_ele_dmg_map).map((node) => ({ node })),
            {
              text: stg('duration'),
              value: 15,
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
