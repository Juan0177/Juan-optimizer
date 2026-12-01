import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { atk_, condBequest, condBequestPath, data, key, stellar_critDMG_obj } =
  weaponFormulas.Silverdawn

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      value: condBequest,
      path: condBequestPath,
      header: headerTemplate(key, st('conditional')),
      name: trm('whiteCrownsBequest'),
      states: {
        on: {
          fields: [
            { node: atk_ },
            ...Object.values(stellar_critDMG_obj).map((node) => ({ node })),
            { text: stg('duration'), value: 6, unit: 's' },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
