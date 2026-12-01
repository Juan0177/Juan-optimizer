import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { baseAtk, condStacks, condStacksPath, data, key, stacksArr, stacksAtk } =
  weaponFormulas.StaffOfTheScarletSands

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: baseAtk,
        },
      ],
    },
    {
      value: condStacks,
      path: condStacksPath,
      header: headerTemplate(key, st('stacks')),
      name: st('hitOp.skill'),
      states: Object.fromEntries(
        stacksArr.map((i) => [
          i,
          {
            name: st('hits', { count: i }),
            fields: [
              {
                node: stacksAtk,
              },
              {
                text: stg('duration'),
                value: 10,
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
