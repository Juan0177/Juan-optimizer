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
  set4Burgeon,
  set4Burning,
  set4Melt,
  set4Overload,
  set4Pyro_dmg_,
  set4Vape,
  stackArr,
} = artifactFormulas.CrimsonWitchOfFlames

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        fields: [
          {
            node: set4Overload,
          },
          {
            node: set4Burning,
          },
          {
            node: set4Burgeon,
          },
          {
            node: set4Vape,
          },
          {
            node: set4Melt,
          },
        ],
      },
      {
        header: setHeader(4),
        value: condStack,
        path: condStackPath,
        name: st('afterUse.skill'),
        states: Object.fromEntries(
          stackArr.map((i) => [
            i,
            {
              name: st('stack', { count: i }),
              fields: [
                {
                  node: set4Pyro_dmg_,
                },
                {
                  text: stg('duration'),
                  value: 10,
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
