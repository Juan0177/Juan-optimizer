import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { condNode, condPath, data, key, set2, set4Charged, set4Norm } =
  artifactFormulas.HeartOfDepth

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        path: condPath,
        value: condNode,
        name: st('afterUse.skill'),
        states: {
          cast: {
            fields: [
              {
                node: set4Norm,
              },
              {
                node: set4Charged,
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
  },
}
export default new ArtifactSheet(sheet, data)
