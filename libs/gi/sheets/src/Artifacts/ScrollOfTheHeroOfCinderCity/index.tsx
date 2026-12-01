import { objKeyMap } from '@genshin-optimizer/common/util'
import { artifactFormulas } from '@genshin-optimizer/engine/formulas'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { ArtifactSheet, setHeaderTemplate } from '../ArtifactSheet'
import type { SetEffectSheet } from '../IArtifactSheet'

const {
  condNightsoulBuffs,
  condNightsoulPaths,
  condNightsouls,
  condReactBuffs,
  condReactPaths,
  condReacts,
  data,
  isNsEleBuffed,
  isReactEleBuffed,
  key,
  reactAndNightsoulOnCount,
  reactNodeOnCount,
} = artifactFormulas.ScrollOfTheHeroOfCinderCity

const setHeader = setHeaderTemplate(key)

const sheet: SetEffectSheet = {
  2: { document: [{ header: setHeader(2) }] },
  4: {
    document: [
      {
        header: setHeader(4),
        teamBuff: true,
        states: (data: UIData) =>
          objKeyMap(
            // Hide current char ele,
            allElementKeys.filter(
              (ele) => data.get(input.charEle).value !== ele
            ),
            (ele) => ({
              value: condReacts[ele],
              path: condReactPaths[ele],
              name: st(`elementalReaction.${ele}`),
              fields: [],
            })
          ),
      },
      {
        teamBuff: true,
        canShow: reactNodeOnCount,
        fields: [
          ...Object.entries(condReactBuffs).flatMap(([key, nodes]) =>
            nodes.map((node) => ({
              node: infoMut(node, {
                path: `${key}_dmg_`,
                isTeamBuff: true,
              }),
              // Hide buffs that aren't enabled by conditionals, since we are showing the buffs separately from the checkboxes
              canShow: (data: UIData) =>
                data.get(isReactEleBuffed[key]).value >= 1,
            }))
          ),
          {
            text: stg('duration'),
            value: 15,
            unit: 's',
          },
        ],
      },
      {
        header: setHeader(4),
        teamBuff: true,
        canShow: reactNodeOnCount,
        states: (data: UIData) =>
          objKeyMap(
            // Only show reactions that are already enabled
            allElementKeys.filter((ele) => data.get(condReacts[ele]).value),
            (ele) => ({
              value: condNightsouls[ele],
              path: condNightsoulPaths[ele],
              name: st(`elementalReaction.nightsoul.${ele}`),
              fields: [],
            })
          ),
      },
      {
        teamBuff: true,
        canShow: reactAndNightsoulOnCount,
        fields: [
          ...Object.entries(condNightsoulBuffs).flatMap(([key, nodes]) =>
            nodes.map((node) => ({
              node: infoMut(node, {
                path: `${key}_dmg_`,
                isTeamBuff: true,
              }),
              // Hide buffs that aren't enabled by conditionals, since we are showing the buffs separately from the checkboxes
              canShow: (data: UIData) =>
                data.get(isNsEleBuffed[key]).value >= 1,
            }))
          ),
          {
            text: stg('duration'),
            value: 20,
            unit: 's',
          },
        ],
      },
    ],
  },
}
export default new ArtifactSheet(sheet, data)
