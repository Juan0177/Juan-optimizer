import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  cond0EnergyNoBurst,
  cond0EnergyNoBurstPath,
  cond0EnergyNoNormal,
  cond0EnergyNoNormalPath,
  data,
  key,
  set2,
  set4_burst_dmg_,
  set4_normal_dmg_,
} = artifactFormulas.FinaleOfTheDeepGalleries

const setHeader = setHeaderTemplate(key)
const [, trm] = trans('artifact', key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        value: cond0EnergyNoBurst,
        path: cond0EnergyNoBurstPath,
        name: trm('noBurst'),
        states: {
          on: {
            fields: [
              {
                node: set4_normal_dmg_,
              },
            ],
          },
        },
      },
      {
        header: setHeader(4),
        value: cond0EnergyNoNormal,
        path: cond0EnergyNoNormalPath,
        name: trm('noNormal'),
        states: {
          on: {
            fields: [
              {
                node: set4_burst_dmg_,
              },
            ],
          },
        },
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
