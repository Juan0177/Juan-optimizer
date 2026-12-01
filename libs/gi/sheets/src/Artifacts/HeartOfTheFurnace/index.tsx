import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  cond4Stellar,
  cond4StellarPath,
  data,
  key,
  set2_atk_,
  set4Stellar_atk_,
  set4_stellar_dmg_obj,
} = artifactFormulas.HeartOfTheFurnace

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
        path: cond4StellarPath,
        value: cond4Stellar,
        name: st('elementalReaction.stellar.triggerOrHit'),
        teamBuff: true,
        states: {
          on: {
            fields: [
              {
                node: set4Stellar_atk_,
              },
              ...Object.values(set4_stellar_dmg_obj).map((nodes) => ({
                node: nodes[0],
              })),
              ...Object.values(set4_stellar_dmg_obj).map((nodes) => ({
                node: nodes[1],
              })),
              {
                text: stg('duration'),
                value: 12,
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
