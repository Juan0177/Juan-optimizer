import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condStack,
  condStackPath,
  data,
  key,
  set2,
  set4Def,
  set4Geo,
  stackArr,
} = artifactFormulas.HuskOfOpulentDreams

const setHeader = setHeaderTemplate(key)
const [, trm] = trans('artifact', key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        value: condStack,
        path: condStackPath,
        teamBuff: true,
        name: trm('condName'),
        states: Object.fromEntries(
          stackArr.map((i) => [
            i,
            {
              name: st('stack', { count: i }),
              fields: [
                { node: set4Def },
                {
                  node: set4Geo,
                },
              ],
            },
          ])
        ),
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
