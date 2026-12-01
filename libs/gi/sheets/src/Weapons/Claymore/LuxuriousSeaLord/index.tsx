import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { burst_dmg_, data, dmg, key } = weaponFormulas.LuxuriousSeaLord

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [{ node: burst_dmg_ }],
    },
    {
      header: headerTemplate(key, st('conditional')),
      fields: [
        {
          node: infoMut(dmg, { name: st('dmg') }),
        },
        {
          text: stg('cd'),
          value: 15,
          unit: 's',
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
