import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { condNode, condPath, data, key, set2, set4Charged, set4StamDec } =
  artifactFormulas.BloodstainedChivalry

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        path: condPath,
        value: condNode,
        name: st('afterDefeatEnemy', { percent: 70 }),
        states: {
          hit: {
            fields: [
              {
                node: set4Charged,
              },
              {
                node: set4StamDec,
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
