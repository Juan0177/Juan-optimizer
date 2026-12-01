import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  atkSPD_,
  charged_dmg_,
  condSet4,
  condSet4Path,
  data,
  key,
  normal_dmg_,
  plunging_dmg_,
  set2,
} = artifactFormulas.DesertPavilionChronicle

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        path: condSet4Path,
        value: condSet4,
        teamBuff: true,
        name: st('hitOp.charged'),
        states: {
          on: {
            fields: [
              {
                node: atkSPD_,
              },
              {
                node: normal_dmg_,
              },
              {
                node: charged_dmg_,
              },
              {
                node: plunging_dmg_,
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
