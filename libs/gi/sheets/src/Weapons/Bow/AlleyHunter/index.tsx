import { range } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { all_dmg_, condPassive, condPassivePath, data, key } =
  weaponFormulas.AlleyHunter

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('conditional')),
      name: trm('condName'),
      states: Object.fromEntries(
        range(1, 10).map((c) => [
          c,
          {
            name: st('seconds', { count: c }),
            fields: [
              {
                node: all_dmg_,
              },
            ],
          },
        ])
      ),
    },
  ],
}

export default new WeaponSheet(sheet, data)
