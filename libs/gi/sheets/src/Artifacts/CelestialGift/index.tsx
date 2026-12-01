import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { active, equal, greaterEq, input, sum } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condSet4,
  condSet4Path,
  data,
  key,
  lightGuidanceBuffObj,
  mortalHymnBuffObj,
  set2,
} = artifactFormulas.CelestialGift

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        canShow: equal(input.flags.isHexerei, 1, 1),
        teamBuff: true,
        path: condSet4Path,
        value: condSet4,
        name: st('afterUse.skill'),
        states: {
          on: {
            fields: [
              ...Object.entries(lightGuidanceBuffObj).flatMap(
                ([key, buffNodes]) =>
                  buffNodes.map((node) => ({
                    node: equal(
                      input.charEle,
                      key.slice(0, key.indexOf('_')),
                      node
                    ),
                  }))
              ),
              ...Object.entries(mortalHymnBuffObj).flatMap(([key, buffNodes]) =>
                buffNodes.map((node) => ({
                  node: greaterEq(
                    sum(
                      equal(input.charEle, key.slice(0, key.indexOf('_')), 1),
                      equal(active.charEle, key.slice(0, key.indexOf('_')), 1)
                    ),
                    1,
                    node
                  ),
                }))
              ),
              {
                text: stg('duration'),
                value: 20,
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
