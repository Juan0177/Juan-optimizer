import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { condState, condStatePath, data, key, set2CA, set2NA, set4CA, set4NA } =
  artifactFormulas.MartialArtist

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: {
    document: [
      { header: setHeader(2), fields: [{ node: set2NA }, { node: set2CA }] },
    ],
  },
  4: {
    document: [
      {
        header: setHeader(4),
        value: condState,
        path: condStatePath,
        name: st('afterUse.skill'),
        states: {
          on: {
            fields: [
              {
                node: set4NA,
              },
              {
                node: set4CA,
              },
              {
                text: stg('duration'),
                value: 8,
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
