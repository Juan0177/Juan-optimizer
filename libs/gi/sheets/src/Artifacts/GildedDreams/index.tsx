import { objKeyMap } from '@genshin-optimizer/common/util'
import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { st, stg, trans } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condOverrideOther,
  condOverrideOtherPath,
  condOverrideSame,
  condOverrideSamePath,
  condPassive,
  condPassivePath,
  data,
  key,
  overrideArr,
  set2,
  set4_atk_,
  set4_eleMas,
} = artifactFormulas.GildedDreams

const setHeader = setHeaderTemplate(key)
const [, trm] = trans('artifact', key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        teamBuff: true,
        path: condPassivePath,
        value: condPassive,
        name: st('afterReaction'),
        states: {
          on: {
            fields: [
              {
                node: set4_atk_,
              },
              {
                node: set4_eleMas,
              },
              {
                text: stg('duration'),
                value: 8,
                unit: 's',
              },
              {
                text: stg('cd'),
                value: 8,
                unit: 's',
              },
            ],
          },
        },
      },
      {
        header: setHeader(4),
        teamBuff: true,
        path: condOverrideSamePath,
        value: condOverrideSame,
        name: trm('overrideSameCond'),
        states: objKeyMap(overrideArr, (override) => ({
          name: st('members', { count: override }),
          fields: [],
        })),
      },
      {
        header: setHeader(4),
        teamBuff: true,
        path: condOverrideOtherPath,
        value: condOverrideOther,
        name: trm('overrideOtherCond'),
        states: objKeyMap(overrideArr, (override) => ({
          name: st('members', { count: override }),
          fields: [],
        })),
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
