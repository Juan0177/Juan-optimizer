import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { allEle_dmg_, charged_dmgInc, condPassive, condPassivePath, data, key } =
  weaponFormulas.HuntersPath

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: Object.values(allEle_dmg_).map((node) => ({
        node,
      })),
    },
    {
      value: condPassive,
      path: condPassivePath,
      header: headerTemplate(key, st('conditional')),
      name: st('hitOp.charged'),
      states: {
        on: {
          fields: [
            {
              node: charged_dmgInc,
            },
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
            {
              text: st('charges'),
              value: 12,
            },
            {
              text: stg('cd'),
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
