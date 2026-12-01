import { objKeyMap } from '@genshin-optimizer/common/util'
import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condSet4,
  condSet4Path,
  data,
  key,
  set2,
  set4_atk_,
  set4_hydro_dmg_,
  stacksArr,
} = artifactFormulas.NymphsDream

const setHeader = setHeaderTemplate(key)
const [, trm] = trans('artifact', key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        path: condSet4Path,
        value: condSet4,
        teamBuff: true,
        name: trm('condName'),
        states: objKeyMap(stacksArr, (stack) => ({
          name: st('stack', { count: stack }),
          fields: [
            {
              node: set4_atk_,
            },
            {
              node: set4_hydro_dmg_,
            },
            {
              text: stg('duration'),
              value: 8,
              unit: 's',
            },
          ],
        })),
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
