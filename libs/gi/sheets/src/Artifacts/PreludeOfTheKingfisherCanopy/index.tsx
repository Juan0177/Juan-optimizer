import { artifactFormulas, betaKits } from '@genshin-optimizer/engine/formulas'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condSet4,
  condSet4Path,
  data,
  key,
  set2_enerRech_,
  set4_burst_dmg_,
  set4_ele_dmg_,
  set4_ele_dmg_inactive,
  set4_skill_dmg_,
  set4Duration,
} = artifactFormulas.PreludeOfTheKingfisherCanopy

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
      // the 7.4 beta's Enlightened effect (the released site keeps the live 4-piece)
      ...(betaKits
        ? [
            {
              header: setHeader(4),
              teamBuff: true,
              value: condSet4,
              path: condSet4Path,
              name: st('hitOp.skillOrBurst'),
              states: {
                on: {
                  fields: [
                    { text: st('enlightened.partyMembers') },
                    ...Object.values(set4_ele_dmg_).map((node) => ({ node })),
                    ...Object.values(set4_ele_dmg_inactive).map((node) => ({
                      node,
                    })),
                    { text: stg('duration'), value: set4Duration, unit: 's' },
                  ],
                },
              },
            },
          ]
        : []),
    ],
  },
}
export default new ArtifactSheet(sheet, data)
