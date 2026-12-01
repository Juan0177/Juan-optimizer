import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condPassiveStacks,
  condPassiveStacksPath,
  data,
  eleMas,
  key,
  stacksArr,
} = weaponFormulas.IbisPiercer

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassiveStacks,
      path: condPassiveStacksPath,
      header: headerTemplate(key, st('stacks')),
      name: st('hitOp.charged'),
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
