import { range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  burstC5,
  burst_normal_dmg_Disp,
  c1Shun_dmg_,
  c2_hp_,
  c4_atkSPD_,
  condBurstInArea,
  condBurstInAreaPath,
  condC1OppHp,
  condC1OppHpPath,
  condC4AfterBurst,
  condC4AfterBurstPath,
  condSkillStacks,
  condSkillStacksPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
  skillStacks_dmgInc,
} = characterFormulas.KamisatoAyato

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
        ...dm.skill.dmgArr.map((_, i) => ({
          node: infoMut(
            dmgFormulas.skill[`dmg${i}` as keyof typeof dmgFormulas.skill],
            {
              name: ct.chg(`skill.skillParams.${i}`),
            }
          ),
        })),
        {
          node: infoMut(dmgFormulas.skill.illusionDmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.6'),
          value: dm.skill.illusionDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.headerTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.dmg, {
            name: ct.ch('c6.dmg'),
          }),
        },
      ],
    }),
    ct.condTem('skill', {
      value: condSkillStacks,
      path: condSkillStacksPath,
      name: ct.ch('skill.namisenStacks'),
      states: (data) =>
        Object.fromEntries(
          range(1, data.get(input.constellation).value >= 2 ? 5 : 4).map(
            (stacks) => [
              stacks,
              {
                name: st('stack', { count: stacks }),
                fields: [
                  {
                    node: infoMut(skillStacks_dmgInc, {
                      name: ct.ch('skill.shun_dmgInc'),
                    }),
                  },
                  {
                    text: st('maxStacks'),
                    value: (data) =>
                      data.get(input.constellation).value >= 2
                        ? dm.skill.maxStacks + dm.constellation2.extraStacks
                        : dm.skill.maxStacks,
                  },
                ],
              },
            ]
          )
        ),
    }),
    ct.condTem('constellation1', {
      value: condC1OppHp,
      path: condC1OppHpPath,
      name: st('enemyLessEqPercentHP', {
        percent: dm.constellation1.oppHpThres_ * 100,
      }),
      states: {
        on: {
          fields: [
            {
              node: infoMut(c1Shun_dmg_, { name: ct.ch('c1.shun_dmg_') }),
            },
          ],
        },
      },
    }),
    ct.headerTem('passive1', {
      fields: [
        {
          text: ct.ch('passive1.afterUse'),
          value: dm.passive1.stacksGained,
        },
        {
          text: ct.ch('passive1.afterExplode'),
          value: (data) =>
            data.get(input.constellation).value >= 2
              ? dm.skill.maxStacks + dm.constellation2.extraStacks
              : dm.skill.maxStacks,
        },
      ],
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          text: ct.ch('c2.addlStacks'),
          value: dm.constellation2.extraStacks,
        },
        {
          canShow: (data) => data.get(c2_hp_).value !== 0,
          node: c2_hp_,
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
    ct.condTem('burst', {
      value: condBurstInArea,
      path: condBurstInAreaPath,
      name: st('activeCharField'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: burst_normal_dmg_Disp,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation4', {
      value: condC4AfterBurst,
      path: condC4AfterBurstPath,
      name: st('afterUse.burst'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: c4_atkSPD_,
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
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
