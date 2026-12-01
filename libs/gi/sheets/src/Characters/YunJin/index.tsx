import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut, input, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  condBurst,
  condBurstPath,
  condC2,
  condC2Path,
  condC4,
  condC4Path,
  data,
  dm,
  dmgFormulas,
  key,
  nodeA4,
  nodeC2,
  nodeC3,
  nodeC4,
  nodeC5,
  nodeC6,
  nodeSkill,
} = characterFormulas.YunJin

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(
            `auto.skillParams.${i + (i > 2 ? -1 : 0) + (i > 4 ? -1 : 0)}`
          ),
          textSuffix:
            i === 2 || i === 4 ? '(1)' : i === 3 || i === 5 ? '(2)' : '',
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
            name: ct.chg('auto.skillParams.5'),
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
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dmg1, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dmg2, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shield, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: (data) =>
            data.get(input.constellation).value >= 1
              ? `${dm.skill.cd} - 18% = ${(dm.skill.cd * (1 - 0.18)).toFixed(
                  2
                )}`
              : `${dm.skill.cd}`,
          unit: 's',
        },
      ],
    },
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
          text: ct.chg('burst.skillParams.4'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.5'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('burst', {
      teamBuff: true,
      value: condBurst,
      path: condBurstPath,
      name: ct.ch('burst'),
      states: {
        on: {
          fields: [
            {
              node: nodeSkill,
            },
            {
              text: ct.chg('burst.skillParams.2'),
              value: dm.burst.duration,
              unit: 's',
            },
            {
              text: ct.chg('burst.skillParams.3'),
              value: dm.burst.triggerNum,
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          node: nodeC2,
        },
      ],
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          node: nodeC6,
        },
      ],
    }),
    ct.condTem('constellation4', {
      // C4 conditional in teambuff panel if burst is enabled
      teamBuff: true,
      canShow: unequal(input.activeCharKey, key, equal(condBurst, 'on', 1)),
      value: condC4,
      path: condC4Path,
      name: st('elementalReaction.crystallizeOrLunar'),
      states: {
        on: {
          fields: [
            {
              node: nodeC4,
            },
            {
              text: stg('duration'),
              value: dm.constellation4.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [{ node: infoMut(nodeA4, { name: ct.ch('a4Inc_') }) }],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    { fields: [{ node: nodeC2 }] },
    ct.condTem('constellation2', {
      teamBuff: true,
      value: condC2,
      path: condC2Path,
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            { node: nodeC2 },
            { text: stg('duration'), value: 12, unit: 's' },
          ],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      value: condC4,
      path: condC4Path,
      name: st('elementalReaction.crystallizeOrLunar'),
      states: {
        on: {
          fields: [
            {
              node: nodeC4,
            },
            {
              text: stg('duration'),
              value: dm.constellation4.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
