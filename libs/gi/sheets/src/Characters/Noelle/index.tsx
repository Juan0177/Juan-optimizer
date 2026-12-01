import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  equal,
  infoMut,
  input,
  percent,
  subscript,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  condBurst,
  condBurstPath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeBurstAtk,
  nodeC2ChargeDMG,
  nodeC2ChargeDec,
  nodeC3,
  nodeC4dmg,
  nodeC5,
} = characterFormulas.Noelle

const ct = charTemplates(key)

const nodeSkillHealChanceBase = infoMut(
  subscript(input.total.skillIndex, dm.skill.healChance),
  { name: ct.chg('skill.skillParams.3'), unit: '%' }
)
const nodeSkillHealChanceC1BurstOn = infoMut(
  equal('on', condBurst, percent(dm.constellation1.healingChance)),
  { name: ct.chg('skill.skillParams.3'), unit: '%' }
)
const nodeSkillHealChanceC1BurstOff = unequal(
  'on',
  condBurst,
  nodeSkillHealChanceBase
)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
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
          node: infoMut(dmgFormulas.charged.spinningDmg, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.finalDmg, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: dm.charged.stamina,
          unit: '/s',
        },
        {
          text: ct.chg('auto.skillParams.7'),
          value: dm.charged.duration,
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
          node: infoMut(dmgFormulas.skill.shield, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.heal, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          //Heal trigger chance
          canShow: (data) => data.get(input.constellation).value === 0,
          node: nodeSkillHealChanceBase,
        },
        {
          canShow: (data) => data.get(input.constellation).value >= 1,
          node: nodeSkillHealChanceC1BurstOff,
        },
        {
          canShow: (data) => data.get(input.constellation).value >= 1,
          node: nodeSkillHealChanceC1BurstOn,
        },
        {
          //Shield Duration
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.shieldDuration,
          unit: 's',
        },
        {
          //Cooldown
          canShow: (data) => data.get(input.asc).value < 4,
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.cd,
          unit: 's',
        },
        {
          canShow: (data) => data.get(input.asc).value >= 4,
          text: ct.chg('skill.skillParams.5'),
          value: ct.ch('p4cd'),
        },
      ],
    },
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.burstDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.skillDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          canShow: (data) => data.get(input.constellation).value < 6,
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.duration,
          unit: 's',
        },
        {
          canShow: (data) => data.get(input.constellation).value >= 6,
          text: ct.chg('burst.skillParams.3'),
          value: ct.ch('c6duration'),
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: dm.burst.cd,
        },
        {
          text: ct.chg('burst.skillParams.5'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('burst', {
      name: ct.chg('burst.name'),
      value: condBurst,
      path: condBurstPath,
      states: {
        on: {
          fields: [
            {
              text: st('infusion.geo'),
              variant: 'geo',
            },
            {
              text: st('attackAoeInc'),
            },
            {
              node: nodeBurstAtk,
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation6', {
      canShow: equal(condBurst, 'on', 1),
      fields: [
        {
          text: st('bonusScaling.atkInc'),
          value: st('bonusScaling.value', {
            value: dm.constellation6.burstAtkBonus * 100,
          }),
          unit: stg('stat.def'),
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.devotionShield, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.passive1.duration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.passive1.cooldown,
          unit: 's',
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          node: nodeC2ChargeDec,
        },
        {
          node: nodeC2ChargeDMG,
        },
      ],
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.fieldsTem('constellation4', {
      fields: [
        {
          node: infoMut(nodeC4dmg, { name: ct.ch('c4dmg') }),
        },
      ],
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
