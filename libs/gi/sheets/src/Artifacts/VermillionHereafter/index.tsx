import { range } from '@genshin-optimizer/common/util'
import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { equal } from '@genshin-optimizer/gi/wr'
import { st } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  afterBurstAtk_,
  condAfterBurst,
  condAfterBurstPath,
  condStacks,
  condStacksPath,
  data,
  key,
  set2,
  stacksAtk_,
} = artifactFormulas.VermillionHereafter

const setHeader = setHeaderTemplate(key)
const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        value: condAfterBurst,
        path: condAfterBurstPath,
        teamBuff: true,
        name: st('afterUse.burst'),
        states: {
          on: {
            fields: [{ node: afterBurstAtk_ }],
          },
        },
      },
      {
        header: setHeader(4),
        value: condStacks,
        path: condStacksPath,
        teamBuff: true,
        name: st('stacks'),
        canShow: equal(condAfterBurst, 'on', 1),
        states: Object.fromEntries(
          range(1, 4).map((stacks) => [
            stacks,
            {
              name: st('stack', { count: stacks }),
              fields: [{ node: stacksAtk_ }],
            },
          ])
        ),
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
