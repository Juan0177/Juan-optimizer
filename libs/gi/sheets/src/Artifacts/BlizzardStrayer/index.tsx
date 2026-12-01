import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { condState, condStatePath, data, key, set2, set4 } =
  artifactFormulas.BlizzardStrayer

const setHeader = setHeaderTemplate(key)
const [, trm] = trans('artifact', key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        value: condState,
        path: condStatePath,
        name: trm('condName'),
        states: {
          cryo: {
            name: trm('condCryo'),
            fields: [{ node: set4 }],
          },
          frozen: {
            name: trm('condFrozen'),
            fields: [{ node: set4 }],
          },
        },
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
