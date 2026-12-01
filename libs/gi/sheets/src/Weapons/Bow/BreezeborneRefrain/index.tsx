import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { condViper, condViperPath, data, enerRech_, key, stellar_dmg_obj } =
  weaponFormulas.BreezeborneRefrain

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: enerRech_,
        },
      ],
    },
    {
      value: condViper,
      path: condViperPath,
      header: headerTemplate(key, st('conditional')),
      name: trm('viperCond'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            ...Object.values(stellar_dmg_obj).flatMap((nodes) =>
              nodes.map((node) => ({
                node,
              }))
            ),
            { text: stg('duration'), value: 12, unit: 's' },
          ],
        },
      },
    },
  ],
}

export default new WeaponSheet(sheet, data)
