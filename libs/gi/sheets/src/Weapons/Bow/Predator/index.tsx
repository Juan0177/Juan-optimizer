import { range } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { charged_dmg_, condPassive, condPassivePath, data, key, normal_dmg_ } =
  weaponFormulas.Predator

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('stacks')),
      name: st('hitOp.cryo'),
      states: Object.fromEntries(
        range(1, 2).map((c) => [
          c,
          {
            name: st('stack', { count: c }),
            fields: [
              {
                node: normal_dmg_,
              },
              {
                node: charged_dmg_,
              },
              {
                text: stg('duration'),
                value: 6,
                unit: 's',
              },
            ],
          },
        ])
      ),
    },
  ],
}

export default new WeaponSheet(sheet, data)
