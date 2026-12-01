import { range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
} from '@genshin-optimizer/gi/wr'
import type { INodeFieldDisplay } from '../../fieldDisplay'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  atk_disp,
  c2pyro_dmg_,
  condA1,
  condA1Path,
  condBurst,
  condBurstPath,
  condC1,
  condC1Path,
  condC2,
  condC2Path,
  condSkill,
  condSkillPath,
  const3TalentInc,
  const5TalentInc,
  data,
  dm,
  dmgFormulas,
  key,
  normal_dmgMult,
  pyro_dmg_,
} = characterFormulas.Yoimiya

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
          multi: [0, 3].includes(i) ? 2 : undefined,
        }),
      })),
    },
    ct.headerTem('constellation6', {
      canShow: equal(condSkill, 'skill', 1),
      fields: dm.normal.hitArr.map(
        (_, i): INodeFieldDisplay => ({
          node: infoMut(dmgFormulas.constellation6[i], {
            name: ct.chg(`auto.skillParams.${i}`),
          }),
        })
      ),
    }),
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.hit, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.full, {
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.kindling, {
            name: ct.chg('auto.skillParams.7'),
          }),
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
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      name: st('afterUse.skill'),
      path: condSkillPath,
      value: condSkill,
      states: {
        skill: {
          fields: [
            {
              text: ct.ch('normPyroInfus'),
            },
            {
              node: normal_dmgMult,
            },
            {
              text: ct.chg('skill.skillParams.1'),
              value: dm.skill.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('passive1', {
      // Conditional for self display
      canShow: equal(condSkill, 'skill', 1),
      value: condA1,
      path: condA1Path,
      name: ct.chg('passive1.name'),
      states: Object.fromEntries(
        range(1, dm.passive1.maxStacks).map((i) => [
          i,
          {
            name: `${i} stack`,
            fields: [
              {
                node: pyro_dmg_,
              },
              {
                text: stg('duration'),
                value: dm.passive1.duration,
                unit: 's',
              },
            ],
          },
        ])
      ),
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
          node: infoMut(dmgFormulas.burst.exp, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: (uiData: UIData) =>
            dm.burst.duration +
            (uiData.get(input.constellation).value >= 1
              ? dm.constellation1.burst_durationInc
              : 0),
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: 60,
        },
      ],
    },
    ct.headerTem('constellation1', {
      fields: [
        {
          text: st('durationInc'),
          value: dm.constellation1.burst_durationInc,
          unit: 's',
        },
      ],
    }),
    ct.condTem('constellation1', {
      name: ct.ch('c1'),
      value: condC1,
      path: condC1Path,
      states: {
        c1: {
          fields: [
            {
              node: constant(dm.constellation1.atk_, { path: 'atk_' }),
            },
            {
              text: stg('duration'),
              value: dm.constellation1.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      teamBuff: true,
      path: condBurstPath,
      value: condBurst,
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            {
              node: atk_disp,
            },
            {
              text: stg('duration'),
              value: dm.passive2.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('passive1', {
      // Conditional from P1 for team buff display when P2 is activated
      canShow: equal(condBurst, 'on', greaterEq(input.asc, 4, 1)),
      teamBuff: true,
      value: condA1,
      path: condA1Path,
      name: ct.chg('passive1.name'),
      states: Object.fromEntries(
        range(1, dm.passive1.maxStacks).map((i) => [
          i,
          {
            name: `${i} stack`,
            fields: [
              {
                node: pyro_dmg_,
              },
              {
                text: stg('duration'),
                value: dm.passive1.duration,
                unit: 's',
              },
            ],
          },
        ])
      ),
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      name: ct.ch('c2'),
      value: condC2,
      path: condC2Path,
      states: {
        c2: {
          fields: [
            {
              node: c2pyro_dmg_,
            },
            {
              text: stg('duration'),
              value: dm.constellation2.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: const3TalentInc }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: const5TalentInc }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
