import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condState,
  condStatePath,
  data,
  key,
  set2,
  set4_critRate_,
  set4_stellarconduct_dmg_,
  set4_superconduct_dmg_,
} = artifactFormulas.DisenchantmentInDeepShadow

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        fields: [
          {
            node: set4_superconduct_dmg_,
          },
          {
            node: set4_stellarconduct_dmg_,
          },
        ],
      },
      {
        header: setHeader(4),
        value: condState,
        path: condStatePath,
        name: st('enemyAffected.superconductOrStellarconduct'),
        states: {
          on: {
            fields: [{ node: set4_critRate_ }],
          },
        },
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
