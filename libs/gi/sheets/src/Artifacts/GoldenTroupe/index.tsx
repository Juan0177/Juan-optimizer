import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { condSet4, condSet4Path, data, key, set2, set4, set4Cond } =
  artifactFormulas.GoldenTroupe

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        fields: [
          {
            node: set4,
          },
        ],
      },
      {
        header: setHeader(4),
        path: condSet4Path,
        value: condSet4,
        name: st('charOffField'),
        states: {
          on: {
            fields: [
              {
                node: set4Cond,
              },
            ],
          },
        },
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
