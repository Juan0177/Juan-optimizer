import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { burst_dmg_, condEnergy, condEnergyPath, data, energyBurst_dmg_, key } =
  weaponFormulas.MoonweaversDawn

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: burst_dmg_,
        },
      ],
    },
    {
      header: headerTemplate(key, st('conditional')),
      path: condEnergyPath,
      value: condEnergy,
      name: trm('cond'),
      states: {
        '60': {
          name: '60',
          fields: [
            {
              node: energyBurst_dmg_,
            },
          ],
        },
        '40': {
          name: '40',
          fields: [
            {
              node: energyBurst_dmg_,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
