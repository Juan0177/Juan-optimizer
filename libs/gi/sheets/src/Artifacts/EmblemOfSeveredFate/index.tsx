import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { burstBonus, data, key, set2 } = artifactFormulas.EmblemOfSeveredFate

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        fields: [
          {
            node: burstBonus,
          },
        ],
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
