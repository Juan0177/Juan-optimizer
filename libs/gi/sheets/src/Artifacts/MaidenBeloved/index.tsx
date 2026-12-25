import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { condState, condStatePath, data, key, set2, set4, set4Inactive } =
  artifactFormulas.MaidenBeloved

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        teamBuff: true,
        value: condState,
        path: condStatePath,
        name: st('afterUse.skillOrBurst'),
        states: {
          on: {
            fields: [
              {
                node: set4,
              },
              {
                node: set4Inactive,
              },
              {
                text: stg('duration'),
                value: 10,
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
