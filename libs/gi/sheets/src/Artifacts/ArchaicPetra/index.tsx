import { ColorText } from '@genshin-optimizer/common/ui'
import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { absorbableEle } from '@genshin-optimizer/gi/consts'
import { stg, trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { condNode, condPath, data, key, set2, set4Nodes } =
  artifactFormulas.ArchaicPetra

const setHeader = setHeaderTemplate(key)
const [, trm] = trans('artifact', key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        path: condPath,
        value: condNode,
        teamBuff: true,
        name: trm('condName'),
        states: Object.fromEntries(
          absorbableEle.map((e) => [
            e,
            {
              name: <ColorText color={e}>{stg(`element.${e}`)}</ColorText>,
              fields: [
                ...set4Nodes[`${e}_dmg_`].map((node) => ({ node })),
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
