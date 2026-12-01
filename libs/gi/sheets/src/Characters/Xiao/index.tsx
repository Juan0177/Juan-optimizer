import { ColorText } from '@genshin-optimizer/common/ui'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut, input, subscript } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a1BurstStackArr,
  a4SkillStackArr,
  all_dmg_,
  c2_enerRech_,
  c4BelowHP_def_,
  charged_dmg_,
  condA1BurstStack,
  condA1BurstStackPath,
  condA4SkillStack,
  condA4SkillStackPath,
  condC2OffField,
  condC2OffFieldPath,
  condC4BelowHP,
  condC4BelowHPPath,
  condInBurst,
  condInBurstPath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeC3,
  nodeC5,
  normal_dmg_,
  plunging_dmg_,
  skill_dmg_,
} = characterFormulas.Xiao

const ct = charTemplates(key)
const lifeDrain = subscript(input.total.burstIndex, dm.burst.drain)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 0 ? 2 : undefined,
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
          node: infoMut(dmgFormulas.skill.press, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.1'),
          value: dm.skill.cd,
          unit: 's',
        },
        {
          text: st('charges'),
          value: (data) => (data.get(input.constellation).value >= 1 ? 3 : 2),
        },
      ],
    },
    ct.condTem('passive2', {
      // A4
      path: condA4SkillStackPath,
      value: condA4SkillStack,
      name: ct.ch('skillStack'),
      states: Object.fromEntries(
        a4SkillStackArr.map((i) => [
          i,
          {
            name: st('uses', { count: i }),
            fields: [{ node: skill_dmg_ }],
          },
        ])
      ),
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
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
    ct.condTem('burst', {
      path: condInBurstPath,
      value: condInBurst,
      name: ct.ch('burst.inBurst'),
      states: {
        inBurst: {
          fields: [
            {
              text: <ColorText color="anemo">{st('infusion.anemo')}</ColorText>,
            },
            {
              node: normal_dmg_,
            },
            {
              node: charged_dmg_,
            },
            {
              node: plunging_dmg_,
            },
            {
              text: st('attackAoeInc'),
            },
            {
              text: ct.ch('burst.incJump'),
            },
            {
              node: infoMut(lifeDrain, {
                name: ct.ch('burst.lifeDrain_'),
                textSuffix: ct.ch('burst.currentHPPerSec'),
                unit: '%',
              }),
            },
            {
              text: stg('duration'),
              value: dm.burst.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('passive1', {
      // A1
      path: condA1BurstStackPath,
      value: condA1BurstStack,
      name: ct.ch('burst.stack'),
      canShow: equal('inBurst', condInBurst, 1),
      states: Object.fromEntries(
        a1BurstStackArr.map((i) => [
          i,
          {
            name: st('seconds', { count: i * 3 }),
            fields: [{ node: all_dmg_ }],
          },
        ])
      ),
    }),
  ]),

  passive1: ct.talentTem('passive1'),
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
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      value: condC2OffField,
      path: condC2OffFieldPath,
      name: st('charOffField'),
      states: {
        on: {
          fields: [
            {
              node: c2_enerRech_,
            },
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
      path: condC4BelowHPPath,
      value: condC4BelowHP,
      name: st('lessPercentHP', {
        percent: dm.constellation4.hpThresh * 100,
      }),
      states: {
        c4BelowHP: {
          fields: [{ node: c4BelowHP_def_ }],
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
