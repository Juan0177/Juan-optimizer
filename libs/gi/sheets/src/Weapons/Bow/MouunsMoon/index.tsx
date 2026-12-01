import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { burst_dmg_, condPassive, condPassivePath, data, energyRange, key } =
  weaponFormulas.MouunsMoon

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('conditional')),
      name: trm('party'),
      states: Object.fromEntries(
        energyRange.map((i) => [
          i,
          {
            name: i.toString(),
            fields: [{ node: burst_dmg_ }],
          },
        ])
      ),
    },
  ],
}
export default new WeaponSheet(sheet, data)
