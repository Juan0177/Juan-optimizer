import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condTeamGeo,
  condTeamGeoPath,
  data,
  def_,
  key,
  normal_dmg_,
  skill_dmg_,
  teamGeo_normal_dmg_,
  teamGeo_skill_dmg_,
} = weaponFormulas.UrakuMisugiri

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: def_,
        },
        {
          node: normal_dmg_,
        },
        {
          node: skill_dmg_,
        },
      ],
    },
    {
      value: condTeamGeo,
      path: condTeamGeoPath,
      header: headerTemplate(key, st('conditional')),
      name: st('teamHitOp.geo'),
      states: {
        on: {
          fields: [
            {
              node: teamGeo_normal_dmg_,
            },
            {
              node: teamGeo_skill_dmg_,
            },
            {
              text: stg('duration'),
              value: 15,
              unit: 's',
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
