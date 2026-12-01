import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const { data, key, set2_enerRech_, set4_burst_dmg_, set4_skill_dmg_ } =
  artifactFormulas.PreludeOfTheKingfisherCanopy

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: {
    document: [{ header: setHeader(2), fields: [{ node: set2_enerRech_ }] }],
  },
  4: {
    document: [
      {
        header: setHeader(4),
        fields: [{ node: set4_skill_dmg_ }, { node: set4_burst_dmg_ }],
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
