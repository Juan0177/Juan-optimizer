import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condStack,
  condStackPath,
  data,
  key,
  set2,
  set4Atk,
  set4Phys,
  stackArr,
} = artifactFormulas.PaleFlame

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        value: condStack,
        path: condStackPath,
        teamBuff: true,
        name: st('hitOp.skill'),
        states: Object.fromEntries(
          stackArr.map((i) => [
            i,
            {
              name: i.toString(),
              fields: [
                { node: set4Atk },
                {
                  node: set4Phys,
                },
                {
                  text: stg('duration'),
                  value: 7,
                  unit: 's',
                },
              ],
            },
          ])
        ),
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
