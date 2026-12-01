import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condNode,
  condPath,
  data,
  hp_,
  key,
  set4Atk,
  set4AtkInactive,
  set4Shield,
  set4ShieldInactive,
} = artifactFormulas.TenacityOfTheMillelith

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: hp_ }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        teamBuff: true,
        path: condPath,
        value: condNode,
        name: st('hitOp.skill'),
        states: {
          cast: {
            fields: [
              {
                node: set4Atk,
              },
              {
                node: set4Shield,
              },
              {
                node: set4AtkInactive,
              },
              {
                node: set4ShieldInactive,
              },
              {
                text: stg('duration'),
                value: 3,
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
