import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { absorbableEle } from '@genshin-optimizer/gi/consts'
import { st } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  anemo_dmg_,
  condSwirlNodes,
  condSwirlPaths,
  condSwirls,
  data,
  key,
  stellarswirl_dmg_,
  swirl_dmg_,
} = artifactFormulas.ViridescentVenerer

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: {
    document: [
      {
        header: setHeader(2),
        fields: [{ node: anemo_dmg_ }],
      },
    ],
  },
  4: {
    document: [
      {
        header: setHeader(4),
        fields: [{ node: swirl_dmg_ }, { node: stellarswirl_dmg_ }],
      },
      {
        header: setHeader(4),
        teamBuff: true,
        states: Object.fromEntries(
          absorbableEle.map((eleKey) => [
            eleKey,
            {
              value: condSwirls[eleKey],
              path: condSwirlPaths[eleKey],
              name: st(`swirlReaction.${eleKey}`),
              fields: [
                ...Object.values(condSwirlNodes[`${eleKey}_enemyRes_`]).map(
                  (node) => ({ node })
                ),
                {
                  text: st(`effectDuration.${eleKey}`),
                  value: 10,
                  unit: 's',
                },
              ],
            },
          ])
        ),
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
