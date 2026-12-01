import { objKeyMap } from '@genshin-optimizer/common/util'
import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condSet4,
  condSet4Path,
  data,
  key,
  set2,
  set4_burst_dmg_,
  set4_skill_dmg_,
  set4_stacks_burst_dmg_,
  set4_stacks_skill_dmg_,
  stacksArr,
} = artifactFormulas.VourukashasGlow

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        fields: [
          {
            node: set4_skill_dmg_,
          },
          {
            node: set4_burst_dmg_,
          },
        ],
      },
      {
        header: setHeader(4),
        path: condSet4Path,
        value: condSet4,
        name: st('takeDmg'),
        states: objKeyMap(stacksArr, (stack) => ({
          name: st('stack', { count: stack }),
          fields: [
            {
              node: set4_stacks_skill_dmg_,
            },
            {
              node: set4_stacks_burst_dmg_,
            },
            {
              text: stg('duration'),
              value: 5,
              unit: 's',
            },
          ],
        })),
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
