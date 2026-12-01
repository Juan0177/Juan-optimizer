import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  atkSPD_,
  condHitPassive,
  condHitPassivePath,
  condTimePassive,
  condTimePassivePath,
  data,
  finalNormal_dmg_,
  hit_normal_dmg_stacksArr,
  key,
  time_normal_dmg_stacksArr,
} = weaponFormulas.TulaytullahsRemembrance

const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: atkSPD_,
        },
      ],
    },
    {
      header: headerTemplate(key, st('conditional')),
      fields: [
        {
          node: finalNormal_dmg_,
        },
      ],
    },
    {
      value: condTimePassive,
      path: condTimePassivePath,
      header: headerTemplate(key, st('stacks')),
      name: st('afterUse.skill'),
      states: Object.fromEntries(
        time_normal_dmg_stacksArr.map((i) => [
          i,
          {
            name: st('seconds', { count: i }),
            fields: [
              {
                //   node: time_normal_dmg_
                // }, {
                text: stg('duration'),
                value: 14,
                unit: 's',
              },
            ],
          },
        ])
      ),
    },
    {
      value: condHitPassive,
      path: condHitPassivePath,
      header: headerTemplate(key, st('stacks')),
      name: st('hitOp.normal'),
      states: Object.fromEntries(
        hit_normal_dmg_stacksArr.map((i) => [
          i,
          {
            name: st('stack', { count: i }),
            fields: [
              {
                //   node: hit_normal_dmg_,
                // }, {
                text: stg('cd'),
                value: 0.3,
                unit: 's',
                fixed: 1,
              },
            ],
          },
        ])
      ),
    },
  ],
}
export default new WeaponSheet(sheet, data)
