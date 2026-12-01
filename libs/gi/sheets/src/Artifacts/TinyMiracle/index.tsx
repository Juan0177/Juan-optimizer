import { ColorText } from '@genshin-optimizer/common/ui'
import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { stg, trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { condEle, condElePath, data, key, set2Nodes, set4Nodes } =
  artifactFormulas.TinyMiracle

const setHeader = setHeaderTemplate(key)
const [, trm] = trans('artifact', key)

const sheet: SetEffectSheet = {
  2: {
    document: [
      {
        header: setHeader(2),
        fields: Object.values(set2Nodes).map((n) => ({ node: n })),
      },
    ],
  },
  4: {
    document: [
      {
        header: setHeader(4),
        path: condElePath,
        value: condEle,
        teamBuff: true,
        name: trm('condName'),
        states: Object.fromEntries(
          allElementKeys.map((e) => [
            e,
            {
              name: <ColorText color={e}>{stg(`element.${e}`)}</ColorText>,
              fields: [
                ...Object.values(set4Nodes).map((n) => ({ node: n })),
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
