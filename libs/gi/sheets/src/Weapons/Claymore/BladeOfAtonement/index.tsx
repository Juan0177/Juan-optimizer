import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condReact,
  condReactPath,
  condStellar,
  condStellarPath,
  data,
  key,
  react_eleMas,
  stellar_atk_,
} = weaponFormulas.BladeOfAtonement

const sheet: IWeaponSheet = {
  document: [
    {
      value: condReact,
      path: condReactPath,
      header: headerTemplate(key, st('conditional')),
      name: st('afterReaction'),
      states: {
        on: {
          fields: [
            {
              node: react_eleMas,
            },
            {
              text: stg('duration'),
              value: 12,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      value: condStellar,
      path: condStellarPath,
      header: headerTemplate(key, st('conditional')),
      name: st('elementalReaction.stellarglimmer'),
      states: {
        on: {
          fields: [
            {
              node: stellar_atk_,
            },
            {
              text: stg('duration'),
              value: 12,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
