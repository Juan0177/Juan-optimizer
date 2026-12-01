import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condState, condStatePath, data, key, state_dmg_, state_dmg_dict } =
  weaponFormulas.FadingTwilight

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      value: condState,
      path: condStatePath,
      header: headerTemplate(key, st('conditional')),
      name: trm('condName'),
      states: Object.fromEntries(
        Object.keys(state_dmg_dict).map((state) => [
          state,
          {
            name: trm(`states.${state}`),
            fields: [{ node: state_dmg_ }],
          },
        ])
      ),
    },
  ],
}
export default new WeaponSheet(sheet, data)
