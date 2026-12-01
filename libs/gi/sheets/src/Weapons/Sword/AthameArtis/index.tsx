import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, greaterEq, infoMut, tally } from '@genshin-optimizer/gi/wr'
import { st, stg, trans } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  burstCritDMG_disp,
  burstHit_selfAtk_,
  burstHit_teamAtk_disp,
  condBurstHit,
  condBurstHitPath,
  data,
  hexerei_selfAtk_,
  hexerei_teamAtk_disp,
  key,
} = weaponFormulas.AthameArtis

const [, trm] = trans('weapon', key)
const sheet: IWeaponSheet = {
  document: [
    {
      header: headerTemplate(key, st('base')),
      fields: [
        {
          node: infoMut(
            { ...burstCritDMG_disp },
            {
              name: trm('burstCritDMG_'),
              unit: '%',
            }
          ),
        },
      ],
    },
    {
      value: condBurstHit,
      path: condBurstHitPath,
      teamBuff: true,
      name: st('hitOp.burst'),
      header: headerTemplate(key, st('conditional')),
      states: {
        on: {
          fields: [
            {
              node: burstHit_selfAtk_,
            },
            {
              node: burstHit_teamAtk_disp,
            },
            {
              text: stg('duration'),
              value: 3,
              unit: 's',
            },
          ],
        },
      },
    },
    {
      header: headerTemplate(key, stg('hexerei')),
      teamBuff: true,
      canShow: greaterEq(tally.hexerei, 2, equal(condBurstHit, 'on', 1)),
      fields: [
        {
          node: hexerei_selfAtk_,
        },
        {
          node: hexerei_teamAtk_disp,
        },
        {
          text: stg('duration'),
          value: 3,
          unit: 's',
        },
      ],
    },
  ],
}
export default new WeaponSheet(sheet, data)
