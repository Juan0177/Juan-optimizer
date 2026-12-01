import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  condP1,
  condP1Path,
  condSkill,
  condSkillPath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeC3,
  nodeC5,
  nodeP1,
  nodesSkill,
  p4BurstDmgInc,
  p4ChargedDmgInc,
  p4PlungingDmgInc,
  p4SKillDmgInc,
  p4normalDmgInc,
} = characterFormulas.Zhongli

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 4 ? 4 : undefined,
        }),
      })),
    },
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.dmg, {
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.7'),
          value: dm.charged.stamina,
        },
      ],
    },
    {
      text: ct.chg('auto.fields.plunging'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.plunging.dmg, {
            name: stg('plunging.dmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging.low, {
            name: stg('plunging.low'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging.high, {
            name: stg('plunging.high'),
          }),
        },
      ],
    },
  ]),

  skill: ct.talentTem('skill', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.stele, {
            name: ct.ch('skill.stele'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.resonance, {
            name: ct.ch('skill.resonance'),
          }),
        },
        {
          text: ct.ch('skill.maxStele'),
          value: (data) => (data.get(input.constellation).value >= 1 ? 2 : 1),
        },
        {
          node: infoMut(dmgFormulas.skill.holdDMG, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shield, {
            name: stg('dmgAbsorption'),
          }),
        },
        {
          text: stg('press.cd'),
          value: dm.skill.pressCD,
          unit: 's',
        },
        {
          text: stg('hold.cd'),
          value: dm.skill.holdCD,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.shileDuration,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      value: condSkill,
      path: condSkillPath,
      teamBuff: true,
      name: ct.ch('skill.nearShield'),
      states: {
        on: {
          fields: Object.values(nodesSkill).map((node) => ({ node })),
        },
      },
    }),
    ct.condTem('passive1', {
      value: condP1,
      path: condP1Path,
      teamBuff: true,
      name: ct.ch('p1cond'),
      states: objKeyMap(range(1, 5), (i) => ({
        name: st('stack', { count: i }),
        fields: [{ node: nodeP1 }],
      })),
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.dmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.1'),
          value: (data) =>
            data.get(input.constellation).value < 4
              ? dm.burst.duration[data.get(input.total.burstIndex).value]
              : `${
                  dm.burst.duration[data.get(input.total.burstIndex).value]
                }s + ${dm.constellation4.durationInc}`,
          fixed: 1,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.enerCost,
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: p4normalDmgInc,
        },
        {
          node: p4ChargedDmgInc,
        },
        {
          node: p4PlungingDmgInc,
        },
        {
          node: p4SKillDmgInc,
        },
        {
          node: p4BurstDmgInc,
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.heal, {
            name: ct.ch('c6heal'),
          }),
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
