import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const { data, key, self_eleDmg_, self_eleMas, team_eleMasDisp } =
  weaponFormulas.AThousandFloatingDreams

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: self_eleMas,
        },
        ...Object.values(self_eleDmg_).map((node) => ({ node })),
      ],
    },
    {
      header: headerTemplate(key, st('teamBuff')),
      teamBuff: true,
      fields: [
        {
          node: team_eleMasDisp,
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
