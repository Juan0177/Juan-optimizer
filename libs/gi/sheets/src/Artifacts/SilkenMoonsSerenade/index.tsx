import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  cond4GleamingMoon,
  cond4GleamingMoonPath,
  data,
  key,
  lunar_dmg_obj,
  set2_enerRech_,
  set4_eleMas,
  set4_eleMasInactive,
} = artifactFormulas.SilkenMoonsSerenade

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: {
    document: [
      {
        fields: [
          {
            node: set2_enerRech_,
          },
        ],
      },
    ],
  },
  4: {
    document: [
      {
        header: setHeader(4),
        path: cond4GleamingMoonPath,
        value: cond4GleamingMoon,
        name: st('hitOp.ele'),
        teamBuff: true,
        states: {
          on: {
            fields: [
              {
                node: set4_eleMas,
              },
              ...Object.values(lunar_dmg_obj).map((nodes) => ({
                node: nodes[0],
              })),
              {
                node: set4_eleMasInactive,
              },
              ...Object.values(lunar_dmg_obj).map((nodes) => ({
                node: nodes[1],
              })),
              {
                text: stg('duration'),
                value: 8,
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
