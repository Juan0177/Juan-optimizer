import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, dmgAoe, dmgOnCryoOp, key } = weaponFormulas.SnowTombedStarsilver

const [, trm] = trans('weapon', key)
const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: infoMut(dmgAoe, { name: trm('aoeDmg') }),
        },
        {
          node: infoMut(dmgOnCryoOp, {
            name: trm('cryoAffectedDmg'),
          }),
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
