import { objKeyMap } from '@genshin-optimizer/common/util'
import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { condMode, condModePath, data, key, normal_dmgInc, set2, triggerArr } =
  artifactFormulas.EchoesOfAnOffering

const setHeader = setHeaderTemplate(key)
const [, trm] = trans('artifact', key)
const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        value: condMode,
        path: condModePath,
        name: trm('mode'),
        states: {
          on: {
            name: trm('always'),
            fields: [{ node: normal_dmgInc }],
          },
          avg: {
            name: trm('avg'),
            fields: [{ node: normal_dmgInc }],
          },
          ...objKeyMap(triggerArr, (chance) => ({
            name: `${(chance * 100).toFixed(2)}%`,
            fields: [
              {
                node: normal_dmgInc,
              },
            ],
          })),
        },
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
