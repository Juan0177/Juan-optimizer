import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { greaterEq } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { condSet4, condSet4Path, data, key, set2, set4Cond, set4Hex } =
  artifactFormulas.ADayCarvedFromRisingWinds

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        path: condSet4Path,
        value: condSet4,
        name: st('hitOp.normalChargedSkillBurst'),
        states: {
          on: {
            fields: [
              {
                node: set4Cond,
              },
              {
                text: stg('duration'),
                value: 6,
                unit: 's',
              },
            ],
          },
        },
      },
      {
        header: setHeader(4),
        canShow: greaterEq(set4Hex, 0.1, 1),
        fields: [
          {
            node: set4Hex,
          },
          {
            text: stg('duration'),
            value: 6,
            unit: 's',
          },
        ],
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
