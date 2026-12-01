import { ColorText } from '@genshin-optimizer/common/ui'
import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  max,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  burstC3,
  burstFanfare_all_dmg_,
  burstFanfare_incHeal_,
  c2Overstack_hp_,
  c6Pneuma_charged_dmgInc,
  c6Pneuma_normal_dmgInc,
  c6Pneuma_plunging_impact_dmgInc,
  c6_charged_dmgInc,
  c6_normal_dmgInc,
  c6_plunging_dmgInc,
  condBurstFanfare,
  condBurstFanfarePath,
  condC2Overstack,
  condC2OverstackPath,
  condC6Pneuma,
  condC6PneumaPath,
  condSkillHpConsumeStacks,
  condSkillHpConsumeStacksPath,
  condc6,
  condc6Path,
  data,
  dm,
  dmgFormulas,
  key,
  member_mult_,
  skillC5,
  skillHpConsumeStacksArr,
} = characterFormulas.Furina

const ct = charTemplates(key)
const burstFanfareArr = range(50, dm.burst.maxFanfare, 50)
const c1FanfareArr = range(
  50,
  dm.burst.maxFanfare + dm.constellation1.fanfareLimitInc,
  50
)
const a4HealInterval = greaterEq(
  input.asc,
  4,
  max(
    prod(
      percent(-dm.passive2.interval_dec_),
      input.total.hp,
      percent(1 / 1000)
    ),
    percent(-dm.passive2.max_interval_dec_)
  )
)
const c2OverstackArr = range(50, dm.constellation2.stacks, 50)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut((dmgFormulas.normal as any)[i], {
          name: ct.chg(`auto.skillParams.${i}`),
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
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.5'),
          value: dm.charged.stam,
        },
      ],
    },
    {
      text: ct.chg('auto.fields.arkhe'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.normal.thornBladeDmg, {
            name: ct.chg('auto.skillParams.8'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.9'),
          value: dm.normal.bladeThornInterval,
          unit: 's',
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
    ct.condTem('constellation6', {
      value: condc6,
      path: condc6Path,
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              text: <ColorText color="hydro">{st('infusion.hydro')}</ColorText>,
            },
            {
              node: c6_normal_dmgInc,
            },
            {
              node: c6_charged_dmgInc,
            },
            {
              node: c6_plunging_dmgInc,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation6', {
      canShow: equal(condc6, 'on', 1),
      path: condC6PneumaPath,
      value: condC6Pneuma,
      name: ct.ch('c6Pneuma'),
      states: {
        on: {
          fields: [
            {
              node: c6Pneuma_normal_dmgInc,
            },
            {
              node: c6Pneuma_charged_dmgInc,
            },
            {
              node: c6Pneuma_plunging_impact_dmgInc,
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.heal, {
            name: ct.ch('c6Healing'),
          }),
        },
        {
          text: st('interval'),
          value: dm.constellation6.ousiaCd,
          unit: 's',
        },
        {
          text: stg('duration'),
          value: dm.constellation6.ousiaDuration,
          unit: 's',
        },
      ],
    }),
  ]),

  skill: ct.talentTem('skill', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.bubbleDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: stg('duration'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.usherDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.chevalDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.crabDmg, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.usherHp * 100,
          unit: st('percentMaxHP'),
          fixed: 1,
        },
        {
          text: ct.chg('skill.skillParams.6'),
          value: dm.skill.chevalHp * 100,
          unit: st('percentMaxHP'),
          fixed: 1,
        },
        {
          text: ct.chg('skill.skillParams.7'),
          value: dm.skill.crabHp * 100,
          unit: st('percentMaxHP'),
          fixed: 1,
        },
        {
          node: infoMut(dmgFormulas.skill.streamsHeal, {
            name: ct.chg('skill.skillParams.8'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      value: condSkillHpConsumeStacks,
      path: condSkillHpConsumeStacksPath,
      name: ct.ch('numOffer'),
      states: objKeyMap(skillHpConsumeStacksArr, (member) => ({
        name: st('members', { count: member }),
        fields: [
          {
            node: infoMut(member_mult_, { name: ct.ch('memberMult_') }),
          },
        ],
      })),
    }),
    ct.headerTem('passive2', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive2.member_dmg_, {
            name: ct.ch('a4MemberDmg'),
          }),
        },
        {
          node: infoMut(a4HealInterval, {
            name: ct.ch('a4HealInterval'),
            unit: '%',
          }),
        },
      ],
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.skillDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: stg('duration'),
          value: dm.burst.duration,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: (data) =>
            data.get(input.constellation).value >= 1
              ? `${dm.burst.maxFanfare} + ${
                  dm.constellation1.fanfareLimitInc
                } = ${dm.burst.maxFanfare + dm.constellation1.fanfareLimitInc}`
              : dm.burst.maxFanfare,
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
    ct.condTem('burst', {
      value: condBurstFanfare,
      path: condBurstFanfarePath,
      name: ct.ch('fanfarePoints'),
      teamBuff: true,
      states: (data) =>
        objKeyMap(
          data.get(input.constellation).value >= 1
            ? c1FanfareArr
            : burstFanfareArr,
          (points) => ({
            name: `${points}`,
            fields: [
              {
                node: burstFanfare_all_dmg_,
              },
              {
                node: burstFanfare_incHeal_,
              },
            ],
          })
        ),
    }),
    ct.headerTem('constellation1', {
      fields: [
        {
          text: ct.ch('c1Inc'),
          value: dm.constellation1.fanfareLimitInc,
        },
        { text: ct.ch('c1Bonus'), value: dm.constellation1.bonusFanfare },
      ],
    }),
    ct.condTem('constellation2', {
      value: condC2Overstack,
      path: condC2OverstackPath,
      name: ct.ch('c2Points'),
      teamBuff: true,
      states: objKeyMap(c2OverstackArr, (point) => ({
        name: `${point}`,
        fields: [
          {
            node: c2Overstack_hp_,
          },
        ],
      })),
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.heal, {
            name: stg('contHealing'),
          }),
        },
        {
          text: st('interval'),
          value: dm.passive1.interval,
          unit: 's',
        },
        {
          text: stg('duration'),
          value: dm.passive1.duration,
          unit: 's',
        },
      ],
    },
  ]),
  passive2: ct.talentTem('passive2'),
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
