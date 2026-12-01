import { objKeyMap } from '@genshin-optimizer/common/util'
import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  burst_dmgInc,
  charged_dmgInc,
  condHealing,
  condHealingPath,
  data,
  healingArr,
  key,
  normal_dmgInc,
  plunging_dmgInc,
  set2,
  skill_dmgInc,
} = artifactFormulas.SongOfDaysPast

const setHeader = setHeaderTemplate(key)
const [, trm] = trans('artifact', key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        value: condHealing,
        path: condHealingPath,
        name: trm('condName'),
        teamBuff: true,
        states: objKeyMap(healingArr, (heal) => ({
          name: `${heal}`,
          fields: [
            {
              node: normal_dmgInc,
            },
            {
              node: charged_dmgInc,
            },
            {
              node: plunging_dmgInc,
            },
            {
              node: skill_dmgInc,
            },
            {
              node: burst_dmgInc,
            },
            {
              text: st('triggerQuota'),
              value: 5,
            },
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
          ],
        })),
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
