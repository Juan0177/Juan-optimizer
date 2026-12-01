import { objKeyMap } from '@genshin-optimizer/common/util'
import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { condStacks, condStacksPath, data, key, set2, set4, set4Arr } =
  artifactFormulas.FragmentOfHarmonicWhimsy

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        value: condStacks,
        path: condStacksPath,
        name: st('bond.changes'),
        states: objKeyMap(set4Arr, (stacks) => ({
          name: st('times', { count: stacks }),
          fields: [
            {
              node: set4,
            },
            {
              text: stg('duration'),
              value: 6,
              unit: 's',
            },
          ],
        })),
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
