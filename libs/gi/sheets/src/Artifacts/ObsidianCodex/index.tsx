import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { stg, trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  cond2NightsoulBlessing,
  cond2NightsoulBlessingPath,
  cond4NightsoulConsume,
  cond4NightsoulConsumePath,
  data,
  key,
  set2_dmg_,
  set4_critRate_,
} = artifactFormulas.ObsidianCodex

const [, trm] = trans('artifact', key)
const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: {
    document: [
      {
        header: setHeader(2),
        path: cond2NightsoulBlessingPath,
        value: cond2NightsoulBlessing,
        name: trm('cond2Name'),
        states: {
          on: {
            fields: [
              {
                node: set2_dmg_,
              },
            ],
          },
        },
      },
    ],
  },
  4: {
    document: [
      {
        header: setHeader(4),
        path: cond4NightsoulConsumePath,
        value: cond4NightsoulConsume,
        name: trm('cond4Name'),
        states: {
          on: {
            fields: [
              {
                node: set4_critRate_,
              },
              {
                text: stg('duration'),
                value: 6,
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
