import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  aggravate_dmg_,
  data,
  electrocharged_dmg_,
  hyperbloom_dmg_,
  key,
  lunarcharged_dmg_,
  overloaded_dmg_,
  set2,
  stellarconduct_dmg_,
  superconduct_dmg_,
} = artifactFormulas.ThunderingFury

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        fields: [
          {
            node: overloaded_dmg_,
          },
          {
            node: electrocharged_dmg_,
          },
          {
            node: lunarcharged_dmg_,
          },
          {
            node: superconduct_dmg_,
          },
          {
            node: stellarconduct_dmg_,
          },
          {
            node: hyperbloom_dmg_,
          },
          {
            node: aggravate_dmg_,
          },
        ],
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
