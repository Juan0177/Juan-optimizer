import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { equal } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  both_bloom_dmg_,
  both_bloom_dmg_inactive,
  both_burgeon_dmg_,
  both_burgeon_dmg_inactive,
  both_hyperbloom_dmg_,
  both_hyperbloom_dmg_inactive,
  both_lunarbloom_dmg_,
  both_lunarbloom_dmg_inactive,
  condAfterHydroOrDendro,
  condAfterHydroOrDendroPath,
  condAfterLunarBloom,
  condAfterLunarBloomPath,
  data,
  key,
  prayerEleMas,
  verseEleMas,
} = weaponFormulas.NightweaversLookingGlass

const [, trm] = trans('weapon', key)

const sheet: IWeaponSheet = {
  document: [
    {
      value: condAfterHydroOrDendro,
      path: condAfterHydroOrDendroPath,
      teamBuff: true,
      header: headerTemplate(key, st('conditional')),
      name: trm('prayerCond'),
      states: {
        on: {
          fields: [
            {
              node: prayerEleMas,
            },
            {
              text: stg('duration'),
              value: 4.5,
              unit: 's',
              fixed: 1,
            },
          ],
        },
      },
    },
    {
      value: condAfterLunarBloom,
      path: condAfterLunarBloomPath,
      teamBuff: true,
      header: headerTemplate(key, st('conditional')),
      name: st('elementalReaction.team.lunarbloom'),
      states: {
        on: {
          fields: [
            {
              node: verseEleMas,
            },
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      canShow: equal(
        condAfterHydroOrDendro,
        'on',
        equal(condAfterLunarBloom, 'on', 1)
      ),
      teamBuff: true,
      fields: [
        {
          node: both_bloom_dmg_,
        },
        {
          node: both_bloom_dmg_inactive,
        },
        {
          node: both_hyperbloom_dmg_,
        },
        {
          node: both_hyperbloom_dmg_inactive,
        },
        {
          node: both_burgeon_dmg_,
        },
        {
          node: both_burgeon_dmg_inactive,
        },
        {
          node: both_lunarbloom_dmg_,
        },
        {
          node: both_lunarbloom_dmg_inactive,
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
