import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { greaterEq } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condSet4,
  condSet4Path,
  data,
  key,
  set2,
  set4CondObj,
  set4Gleam,
  set4GleamObj,
} = artifactFormulas.AubadeOfMorningstarAndMoon

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        path: condSet4Path,
        value: condSet4,
        name: st('charOffField'),
        states: {
          on: {
            fields: [
              ...Object.values(set4CondObj).map((node) => ({ node })),
              {
                text: stg('duration'),
                value: 3,
                unit: 's',
              },
            ],
          },
        },
      },
      {
        header: setHeader(4),
        canShow: greaterEq(set4Gleam, 0.1, 1),
        fields: [
          ...Object.values(set4GleamObj).map((node) => ({ node })),
          {
            text: stg('duration'),
            value: 3,
            unit: 's',
          },
        ],
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
