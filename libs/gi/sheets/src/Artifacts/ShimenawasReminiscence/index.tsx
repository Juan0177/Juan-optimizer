import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { stg, trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  data,
  key,
  set2,
  set4Charged,
  set4Norm,
  set4Plunge,
  usedEnergyState,
  usedEnergyStatePath,
} = artifactFormulas.ShimenawasReminiscence

const setHeader = setHeaderTemplate(key)
const [, trm] = trans('artifact', key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        value: usedEnergyState,
        path: usedEnergyStatePath,
        name: trm('afterUseEnergy'),
        states: {
          used: {
            fields: [
              {
                node: set4Norm,
              },
              {
                node: set4Charged,
              },
              {
                node: set4Plunge,
              },
              {
                text: stg('duration'),
                value: 10,
                unit: 's',
              },
            ],
          },
        },
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
