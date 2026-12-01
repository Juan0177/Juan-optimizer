import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  base_def_,
  condMoondrift,
  condMoondriftPath,
  condSkillOrLc,
  condSkillOrLcPath,
  data,
  key,
  self_geo_dmg_,
  self_lunarcrystallize_dmg_,
  team_geo_dmg_disp,
  team_lunarcrystallize_dmg_,
} = weaponFormulas.GoldenFrostboundOath

const [, trm] = trans('weapon', key)
const team_lunarcrystallize_dmg_disp = { ...team_geo_dmg_disp }

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: base_def_,
        },
      ],
    },
    {
      value: condSkillOrLc,
      path: condSkillOrLcPath,
      header: headerTemplate(key, st('conditional')),
      name: trm('condName'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: self_geo_dmg_,
            },
            {
              node: self_lunarcrystallize_dmg_,
            },
            {
              text: stg('duration'),
              value: 6,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      value: condMoondrift,
      path: condMoondriftPath,
      header: headerTemplate(key, st('conditional')),
      name: st('elementalReaction.moondriftNearby'),
      teamBuff: true,
      canShow: equal(condSkillOrLc, 'on', 1),
      states: {
        on: {
          fields: [
            {
              node: team_geo_dmg_disp,
            },
            {
              node: infoMut(
                team_lunarcrystallize_dmg_disp,
                team_lunarcrystallize_dmg_.info!
              ),
            },
          ],
        },
      },
    },
  ],
}
export default new WeaponSheet(sheet, data)
