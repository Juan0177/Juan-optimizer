import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { equal } from '@genshin-optimizer/gi/wr'
import { st } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  afterSkill_geo_dmg_,
  condAfterSkill,
  condAfterSkillPath,
  condCrystallize,
  condCrystallizePath,
  crystallize_geo_dmg_,
  data,
  key,
  set2,
} = artifactFormulas.NighttimeWhispersInTheEchoingWoods

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2), fields: [{ node: set2 }] }] },
  4: {
    document: [
      {
        header: setHeader(4),
        value: condAfterSkill,
        path: condAfterSkillPath,
        name: st('hitOp.skill'),
        states: {
          on: {
            fields: [
              {
                node: afterSkill_geo_dmg_,
              },
            ],
          },
        },
      },
      {
        header: setHeader(4),
        value: condCrystallize,
        path: condCrystallizePath,
        canShow: equal(condAfterSkill, 'on', 1),
        name: st('protectedByShieldCrystalOrLunar'),
        states: {
          on: {
            fields: [
              {
                node: crystallize_geo_dmg_,
              },
            ],
          },
        },
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
