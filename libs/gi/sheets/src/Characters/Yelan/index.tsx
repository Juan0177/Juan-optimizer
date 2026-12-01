import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a1_hp_,
  a4Dmg_Disp,
  a4Stacks,
  burstC3,
  c4Hp_,
  c4Stacks,
  condA4Stacks,
  condA4StacksPath,
  condC4Stacks,
  condC4StacksPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC5,
} = characterFormulas.Yelan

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
          multi: i === 3 ? 2 : undefined,
        }),
      })),
    },
    ct.headerTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.barbDmg, {
            name: ct.ch('c6.dmg'),
          }),
        },
        {
          text: st('charges'),
          value: dm.constellation6.charges,
        },
        {
          text: stg('duration'),
          value: dm.constellation6.duration,
          unit: 's',
        },
      ],
    }),
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.aimedCharged, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
      ],
    },
    {
      text: ct.chg('auto.fields.breakthrough'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.barb, {
            name: ct.chg('auto.skillParams.6'),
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
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.1'),
          value: dm.skill.maxDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
        {
          canShow: (data) => data.get(input.constellation).value >= 1,
          text: st('charges'),
          value: 2,
        },
      ],
    },
    ct.condTem('constellation4', {
      path: condC4StacksPath,
      value: condC4Stacks,
      teamBuff: true,
      name: ct.ch('c4.condName'),
      states: Object.fromEntries(
        c4Stacks.map((stacks) => [
          stacks,
          {
            name: st('stack', { count: stacks }),
            fields: [
              {
                node: c4Hp_,
              },
              {
                text: stg('duration'),
                value: dm.constellation4.duration,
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
          node: infoMut(dmgFormulas.burst.pressDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.throwDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: stg('duration'),
          value: dm.burst.duration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: stg('energyCost'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('passive2', {
      path: condA4StacksPath,
      value: condA4Stacks,
      teamBuff: true,
      name: st('afterUse.burst'),
      states: Object.fromEntries(
        a4Stacks.map((stack) => [
          stack,
          {
            name: st('seconds', { count: stack }),
            fields: [
              {
                node: infoMut(a4Dmg_Disp, { path: 'all_dmg_' }),
              },
            ],
          },
        ])
      ),
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.arrowDmg, {
            name: ct.ch('c2.dmg'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.constellation2.cd,
          unit: 's',
          fixed: 1,
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      fields: [
        {
          node: a1_hp_,
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          text: st('addlCharges'),
          value: 1,
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
