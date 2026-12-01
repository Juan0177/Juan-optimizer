import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condIrreparaable,
  condIrreparablePath,
  condUnforgivable,
  condUnforgivablePath,
  data,
  irreparable_burst_dmg_,
  irreparable_skill_dmg_,
  key,
  unforgivable_charged_dmg_,
  unforgivable_normal_dmg_,
} = weaponFormulas.DisasterAndRemorse

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      value: condUnforgivable,
      path: condUnforgivablePath,
      header: headerTemplate(key, st('conditional')),
      name: trm('unforgivable'),
      states: {
        on: {
          fields: [
            {
              node: unforgivable_normal_dmg_,
            },
            {
              node: unforgivable_charged_dmg_,
            },
          ],
        },
      },
    },
    {
      value: condIrreparaable,
      path: condIrreparablePath,
      header: headerTemplate(key, st('conditional')),
      name: trm('irreparable'),
      states: {
        on: {
          fields: [
            {
              node: irreparable_skill_dmg_,
            },
            {
              node: irreparable_burst_dmg_,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
