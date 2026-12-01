import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condReact, condreactPath, data, key, react_atk_ } =
  weaponFormulas.Frostbreath

const sheet: IWeaponSheet = {
  document: [
    {
      value: condReact,
      path: condreactPath,
      header: headerTemplate(key, st('conditional')),
      name: st('elementalReaction.cryoOrHydro'),
      states: {
        on: {
          fields: [
            {
              node: react_atk_,
            },
            {
              text: stg('duration'),
              value: 15,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: 16,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
