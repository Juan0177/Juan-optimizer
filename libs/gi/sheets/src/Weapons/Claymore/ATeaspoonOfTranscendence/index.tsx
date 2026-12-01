import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atk_,
  condPassive,
  condPassivePath,
  data,
  key,
  passiveArr,
  stellarconduct_dmg_,
  stellarswirl_dmg_,
} = weaponFormulas.ATeaspoonOfTranscendence

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: atk_,
        },
      ],
    },
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('stacks')),
      name: st('hitOp.charged'),
      states: Object.fromEntries(
        passiveArr.map((c) => [
          c,
          {
            name: st('stack', { count: c }),
            fields: [
              {
                node: stellarconduct_dmg_,
              },
              {
                node: stellarswirl_dmg_,
              },
              {
                text: stg('duration'),
                value: 5,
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
