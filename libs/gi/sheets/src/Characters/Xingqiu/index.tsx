import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  condBurst,
  condBurstPath,
  condC2,
  condC2Path,
  condSkill,
  condSkillPath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeA4,
  nodeC2,
  nodeC3,
  nodeC4,
  nodeC5,
} = characterFormulas.Xingqiu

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
          multi: i === 2 || i === 4 ? 2 : undefined,
        }),
      })),
    },
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.dmg1, {
            name: ct.chg('auto.skillParams.5'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.dmg2, {
            name: ct.chg('auto.skillParams.5'),
            textSuffix: '(2)',
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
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
          node: infoMut(dmgFormulas.skill.press1, {
            name: ct.chg('skill.skillParams.0'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.press2, {
            name: ct.chg('skill.skillParams.0'),
            textSuffix: '(2)',
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      teamBuff: true,
      value: condSkill,
      path: condSkillPath,
      name: ct.ch('skillCond'),
      states: {
        on: {
          fields: [
            {
              node: dmgFormulas.skill.dmgRed_,
            },
          ],
        },
      },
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
            data.get(input.constellation).value >= 2
              ? `${dm.burst.duration}s + ${
                  dm.constellation2.burst_duration
                }s = ${dm.burst.duration + dm.constellation2.burst_duration}`
              : `${dm.burst.duration}`,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.cost,
        },
      ],
    },
    ct.condTem('constellation4', {
      value: condBurst,
      path: condBurstPath,
      name: ct.ch('burstCond'),
      states: {
        on: {
          fields: [
            {
              node: nodeC4,
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.healing, {
            name: stg('healing'),
          }),
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: nodeA4,
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      value: condC2,
      path: condC2Path,
      teamBuff: true,
      name: ct.ch('c2Cond'),
      states: {
        on: {
          fields: [
            {
              node: nodeC2,
            },
          ],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
