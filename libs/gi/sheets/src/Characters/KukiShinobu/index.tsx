import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a1Heal_,
  a4Skill_dmgInc,
  a4Skill_healInc,
  burstC5,
  c6eleMas,
  condC6Trigger,
  condC6TriggerPath,
  condUnderHP,
  condUnderHPPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
} = characterFormulas.KukiShinobu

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
            name: ct.chg('auto.skillParams.4'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.dmg2, {
            name: ct.chg('auto.skillParams.4'),
            textSuffix: '(2)',
          }),
        },
        {
          text: ct.chg('auto.skillParams.5'),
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
          node: infoMut(dmgFormulas.skill.pressDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.ringHeal, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.ringDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.cost * 100,
          unit: st('percentCurrentHP'),
        },
        {
          text: stg('duration'),
          value: (data) =>
            data.get(input.constellation).value >= 2
              ? `${dm.skill.duration}s + ${dm.constellation2.skillDurInc}s = ${
                  dm.skill.duration + dm.constellation2.skillDurInc
                }`
              : dm.skill.duration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.headerTem('passive2', {
      fields: [
        {
          node: infoMut(a4Skill_healInc, { name: ct.ch('a4.heal') }),
        },
        {
          node: a4Skill_dmgInc,
        },
      ],
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          text: st('durationInc'),
          value: dm.constellation2.skillDurInc,
          unit: 's',
        },
      ],
    }),
    ct.headerTem('constellation4', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.markDmg, {
            name: ct.ch('c4.dmg'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.constellation4.cd,
          unit: 's',
        },
      ],
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.singleDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: stg('duration'),
          value: (data) =>
            data.get(condUnderHP).value === 'on'
              ? `${dm.burst.durationBase}s + ${
                  dm.burst.durationExtend - dm.burst.durationBase
                }s = ${dm.burst.durationExtend}`
              : dm.burst.durationBase,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: stg('energyCost'),
          value: dm.burst.cost,
        },
      ],
    },
    ct.condTem('burst', {
      name: st('lessEqPercentHP', { percent: dm.passive1.hpThresh_ * 100 }),
      value: condUnderHP,
      path: condUnderHPPath,
      states: {
        on: {
          fields: [
            {
              text: st('durationInc'),
              value: dm.burst.durationExtend - dm.burst.durationBase,
              fixed: 1,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation1', {
      fields: [
        {
          text: st('aoeInc'),
          value: dm.constellation1.aoeInc * 100,
          unit: '%',
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      name: st('lessEqPercentHP', { percent: dm.passive1.hpThresh_ * 100 }),
      value: condUnderHP,
      path: condUnderHPPath,
      states: {
        on: {
          fields: [
            {
              node: a1Heal_,
            },
          ],
        },
      },
    }),
  ]),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condC6Trigger,
      path: condC6TriggerPath,
      name: st('lessPercentHP', {
        percent: dm.constellation6.hpThresh_ * 100,
      }),
      states: {
        on: {
          fields: [
            {
              node: c6eleMas,
            },
            {
              text: stg('duration'),
              value: dm.constellation6.duration,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: dm.constellation6.cd,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
