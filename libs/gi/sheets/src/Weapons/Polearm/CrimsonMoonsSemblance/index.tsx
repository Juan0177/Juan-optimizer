import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { all_dmg_, condBond, condBondPath, data, dmg_1, key } =
  weaponFormulas.CrimsonMoonsSemblance

const sheet: IWeaponSheet = {
  document: [
    {
      value: condBond,
      path: condBondPath,
      header: headerTemplate(key, st('conditional')),
      name: st('bond.current'),
      states: {
        '1': {
          name: '< 30%',
          fields: [
            {
              node: dmg_1,
            },
          ],
        },
        '2': {
          name: '>= 30%',
          fields: [
            {
              node: all_dmg_,
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
