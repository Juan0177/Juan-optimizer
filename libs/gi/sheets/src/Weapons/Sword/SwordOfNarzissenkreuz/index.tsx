import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, dmg, hasArkhe, key } = weaponFormulas.SwordOfNarzissenkreuz

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('dmg')),
      canShow: equal(hasArkhe, 0, 1),
      fields: [{ node: infoMut(dmg, { name: st('dmg') }) }],
    },
  ],
}
export default new WeaponSheet(sheet, data)
