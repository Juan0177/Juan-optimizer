import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  base_bloom_dmg_,
  base_burgeon_dmg_,
  base_hyperbloom_dmg_,
  base_lunarbloom_dmg_,
  condStacks,
  condStacksPath,
  data,
  key,
  set2,
  stack_bloom_dmg_,
  stack_burgeon_dmg_,
  stack_hyperbloom_dmg_,
  stack_lunarbloom_dmg_,
  stacksArr,
} = artifactFormulas.FlowerOfParadiseLost

const [, trm] = trans('artifact', key)
const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        fields: [
          {
            node: base_bloom_dmg_,
          },
          {
            node: base_hyperbloom_dmg_,
          },
          {
            node: base_burgeon_dmg_,
          },
          {
            node: base_lunarbloom_dmg_,
          },
        ],
      },
      {
        header: setHeader(4),
        path: condStacksPath,
        value: condStacks,
        name: trm('condName'),
        states: Object.fromEntries(
          stacksArr.map((stack) => [
            stack,
            {
              name: st('stack', { count: stack }),
              fields: [
                {
                  node: stack_bloom_dmg_,
                },
                {
                  node: stack_hyperbloom_dmg_,
                },
                {
                  node: stack_burgeon_dmg_,
                },
                {
                  node: stack_lunarbloom_dmg_,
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
