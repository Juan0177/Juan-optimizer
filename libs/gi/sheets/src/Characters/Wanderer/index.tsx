import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, greaterEq, infoMut, input } from '@genshin-optimizer/gi/wr'
import { stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  afterSkill_charged_mult_,
  afterSkill_normal_mult_,
  burstC3,
  c1AfterSkill_atkSPD_,
  c1BonusScaling_,
  c2AfterSkill_burst_dmg_,
  c2PointsArr,
  condAfterSkill,
  condAfterSkillPath,
  condC2Points,
  condC2PointsPath,
  condSkillCryoContact,
  condSkillCryoContactPath,
  condSkillPyroContact,
  condSkillPyroContactPath,
  data,
  datamine,
  dmgFormulas,
  key,
  skillC5,
  skillCryo_critRate_,
  skillPyro_atk_,
} = characterFormulas.Wanderer

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: datamine.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 2 ? 2 : undefined,
        }),
      })),
    },
    ct.headerTem('constellation6', {
      canShow: equal(condAfterSkill, 'on', 1),
      fields: datamine.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.constellation6[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 2 ? 2 : undefined,
        }),
      })),
    }),
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.dmg, {
            name: ct.chg('auto.skillParams.3'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.4'),
          value: datamine.charged.stamina,
        },
      ],
    },
    {
      text: ct.chg('auto.fields.plunging'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.plunging['dmg'], {
            name: stg('plunging.dmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging['low'], {
            name: stg('plunging.low'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging['high'], {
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
          text: ct.chg('skill.skillParams.3'),
          value: datamine.skill.skyDwellerPoints,
        },
        {
          text: stg('cd'),
          value: datamine.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      path: condAfterSkillPath,
      value: condAfterSkill,
      name: ct.ch('windfavoredState'),
      states: {
        on: {
          fields: [
            {
              node: afterSkill_normal_mult_,
            },
            {
              node: afterSkill_charged_mult_,
            },
          ],
        },
      },
    }),
    ct.condTem('passive1', {
      canShow: equal(condAfterSkill, 'on', 1),
      states: {
        pyro: {
          path: condSkillPyroContactPath,
          value: condSkillPyroContact,
          name: ct.ch('p1.pyroCondName'),
          fields: [
            {
              node: skillPyro_atk_,
            },
          ],
        },
        cryo: {
          path: condSkillCryoContactPath,
          value: condSkillCryoContact,
          name: ct.ch('p1.cryoCondName'),
          fields: [
            {
              node: skillCryo_critRate_,
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation1', {
      canShow: equal(condAfterSkill, 'on', 1),
      fields: [
        {
          node: c1AfterSkill_atkSPD_,
        },
      ],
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
          text: stg('cd'),
          value: datamine.burst.cd,
          unit: 's',
        },
        {
          text: stg('energyCost'),
          value: datamine.burst.enerCost,
        },
      ],
    },
    ct.condTem('constellation2', {
      path: condC2PointsPath,
      value: condC2Points,
      canShow: equal(condAfterSkill, 'on', 1),
      name: ct.ch('c2CondName'),
      states: Object.fromEntries(
        c2PointsArr.map((points) => [
          points,
          {
            name: points.toString(),
            fields: [
              {
                node: c2AfterSkill_burst_dmg_,
              },
            ],
          },
        ])
      ),
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive2.dmg, { name: ct.ch('p2Dmg') }),
        },
      ],
    }),
    ct.headerTem('constellation1', {
      canShow: greaterEq(input.asc, 4, 1),
      fields: [
        {
          node: c1BonusScaling_,
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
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
