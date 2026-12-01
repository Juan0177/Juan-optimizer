import { objKeyMap } from '@genshin-optimizer/common/util'
import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condSet4,
  condSet4Path,
  data,
  key,
  set2_charged_dmg_,
  set2_normal_dmg_,
  set4_critRate_,
  stacksArr,
} = artifactFormulas.MarechausseeHunter

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: {
    document: [
      {
        header: setHeader(2),
        fields: [{ node: set2_normal_dmg_ }, { node: set2_charged_dmg_ }],
      },
    ],
  },
  4: {
    document: [
      {
        header: setHeader(4),
        path: condSet4Path,
        value: condSet4,
        name: st('hpChange'),
        states: objKeyMap(stacksArr, (stack) => ({
          name: st('stack', { count: stack }),
          fields: [
            {
              node: set4_critRate_,
            },
            {
              text: stg('duration'),
              value: 5,
              unit: 's',
            },
          ],
        })),
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
