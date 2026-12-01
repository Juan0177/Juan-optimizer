import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { charged_dmg_, condAfterHit, condAfterHitPath, data, dmg, key } =
  weaponFormulas.ScionOfTheBlazingSun

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('dmg')),
      fields: [
        {
          node: infoMut(dmg, { name: trm('dmg') }),
        },
      ],
    },
    {
      header: headerTemplate(key, st('conditional')),
      path: condAfterHitPath,
      value: condAfterHit,
      name: trm('condName'),
      states: {
        on: {
          fields: [
            {
              node: charged_dmg_,
            },
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: 10,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
