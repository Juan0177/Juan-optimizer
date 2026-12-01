import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { condState, condStatePath, data, key, set2, set4CA, set4NA } =
  artifactFormulas.RetracingBolide

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        value: condState,
        path: condStatePath,
        name: st('protectedByShield'),
        states: {
          on: {
            fields: [
              {
                node: set4NA,
              },
              {
                node: set4CA,
              },
            ],
          },
        },
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
