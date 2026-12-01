import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  cond4Ss,
  cond4SsPath,
  data,
  key,
  set2_atk_,
  set4_critRate_,
  set4_stellarswirl_dmg_,
} = artifactFormulas.ScarletProof

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: {
    document: [
      {
        fields: [
          {
            node: set2_atk_,
          },
        ],
      },
    ],
  },
  4: {
    document: [
      {
        header: setHeader(4),
        path: cond4SsPath,
        value: cond4Ss,
        name: st('elementalReaction.stellarswirl'),
        states: {
          on: {
            fields: [
              {
                node: set4_critRate_,
              },
              {
                node: set4_stellarswirl_dmg_,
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
