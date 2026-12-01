import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condSymbolsConsumed,
  condSymbolsConsumedPath,
  data,
  eleMas,
  key,
  symbolsConsumedArr,
} = weaponFormulas.PortablePowerSaw

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      value: condSymbolsConsumed,
      path: condSymbolsConsumedPath,
      teamBuff: true,
      header: headerTemplate(key, st('stacks')),
      name: trm('condName'),
      states: objKeyMap(symbolsConsumedArr, (symbol) => ({
        name: `${symbol}`,
        fields: [
          {
            node: eleMas,
          },
          {
            text: stg('duration'),
            value: 10,
            unit: 's',
          },
          {
            text: stg('cd'),
            value: 15,
            unit: 's',
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
