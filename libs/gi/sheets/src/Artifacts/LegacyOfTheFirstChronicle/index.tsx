import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condRadiance,
  condRadiancePath,
  data,
  key,
  set2_atk_,
  set4_cryo_critRate_,
  set4_stellar_critRate_obj,
} = artifactFormulas.LegacyOfTheFirstChronicle

const setHeader = setHeaderTemplate(key)
const [, trm] = trans('artifact', key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2_atk_ }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        value: condRadiance,
        path: condRadiancePath,
        name: trm('condName'),
        states: {
          on: {
            fields: [
              { node: set4_cryo_critRate_ },
              ...Object.values(set4_stellar_critRate_obj).map((node) => ({
                node,
              })),
            ],
          },
        },
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
