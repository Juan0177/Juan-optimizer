import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { data, key, res_, set2 } = artifactFormulas.DefendersWill

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        fields: Object.values(res_).map((node) => ({ node })),
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
