import { ColorText } from '@genshin-optimizer/common/ui'
import { objKeyMap } from '@genshin-optimizer/common/util'
import { weaponFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../../SheetUtil'
import type { IWeaponSheet } from '../../IWeaponSheet'
import { headerTemplate, WeaponSheet } from '../../WeaponSheet'

const {
  condPassive,
  condPassivePath,
  data,
  electro_dmg_disp,
  electro_dmg_dispInactive,
  key,
  nonElectroEle,
  nonElectro_dmg_disp,
} = weaponFormulas.HakushinRing

const condNames = {
  anemo: <ColorText color="swirl">{stg('reaction.swirl')}</ColorText>,
  cryo: (
    <ColorText color="superconduct">{stg('reaction.superconduct')}</ColorText>
  ),
  geo: <ColorText color="crystallize">{stg('reaction.crystallize')}</ColorText>,
  pyro: <ColorText color="overloaded">{stg('reaction.overloaded')}</ColorText>,
  hydro: (
    <ColorText color="electrocharged">
      {stg('reaction.electrocharged')}
    </ColorText>
  ),
  dendro: <ColorText color="aggravate">{stg('reaction.aggravate')}</ColorText>,
}

const sheet: IWeaponSheet = {
  document: [
    {
      value: condPassive,
      path: condPassivePath,
      name: st('elementalReaction.electro'),
      teamBuff: true,
      header: headerTemplate(key, st('conditional')),
      states: objKeyMap(nonElectroEle, (ele) => ({
        name: condNames[ele],
        fields: [
          {
            node: infoMut(nonElectro_dmg_disp[ele][0], {
              path: `${ele}_dmg_`,
              isTeamBuff: true,
            }),
          },
          {
            node: nonElectro_dmg_disp[ele][1],
          },
          {
            node: infoMut(electro_dmg_disp, {
              path: 'electro_dmg_',
              isTeamBuff: true,
            }),
          },
          {
            node: electro_dmg_dispInactive,
          },
          {
            text: stg('duration'),
            value: 6,
            unit: 's',
          },
        ],
      })),
    },
  ],
}
export default new WeaponSheet(sheet, data)
