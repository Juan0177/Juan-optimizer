import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { atk_, condStacks, condStacksPath, data, eleMas, key, stacksArr } =
  weaponFormulas.FruitOfFulfillment

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      teamBuff: true,
      header: headerTemplate(key, st('stacks')),
      path: condStacksPath,
      value: condStacks,
      name: trm('stackName'),
      states: Object.fromEntries(
        stacksArr.map((stack) => [
          stack,
          {
            name: st('stack', { count: stack }),
            fields: [
              {
                node: eleMas,
              },
              {
                node: atk_,
              },
            ],
          },
        ])
      ),
    },
  ],
}
export default new WeaponSheet(sheet, data)
