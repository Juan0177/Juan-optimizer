import { range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  burstC5,
  c6_charged_dmg_,
  c6_normal_dmg_,
  c6_plunging_dmg_,
  condC6AfterBarrier,
  condC6AfterBarrierPath,
  condP1BarrierStacks,
  condP1BarrierStacksPath,
  data,
  dm,
  dmgFormulas,
  elementKey,
  key,
  p1_shield_,
  p2Collapse_dmgInc,
  skillC3,
} = characterFormulas.Thoma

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
          multi: i === 2 ? 2 : undefined,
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
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.minShield, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.minPyroShield, {
            name: st(`dmgAbsorption.${elementKey}`),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.maxShield, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.maxPyroShield, {
            name: st(`dmgAbsorption.max.${elementKey}`),
          }),
        },
        {
          text: stg('duration'),
          value: dm.skill.shieldDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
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
          node: infoMut(dmgFormulas.burst.collapseDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.shield, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.pyroShield, {
            name: st(`dmgAbsorption.${elementKey}`),
          }),
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.shieldDuration,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: (data) =>
            data.get(input.constellation).value >= 2
              ? `${dm.burst.scorchingDuration}s + ${dm.c2.burstDuration}s = ${
                  dm.burst.scorchingDuration + dm.c2.burstDuration
                }`
              : dm.burst.scorchingDuration,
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
    ct.condTem('passive1', {
      value: condP1BarrierStacks,
      path: condP1BarrierStacksPath,
      name: ct.ch('refreshBarrier'),
      teamBuff: true,
      states: Object.fromEntries(
        range(1, dm.passive1.maxStacks).map((stacks) => [
          stacks,
          {
            name: st('stack', { count: stacks }),
            fields: [
              {
                node: p1_shield_,
              },
              {
                text: stg('duration'),
                value: dm.passive1.duration,
                unit: 's',
              },
              {
                text: st('triggerCD'),
                value: dm.passive1.cd,
                unit: 's',
                fixed: 1,
              },
            ],
          },
        ])
      ),
    }),
    ct.headerTem('passive2', {
      fields: [
        {
          node: infoMut(p2Collapse_dmgInc, { name: ct.ch('a2') }),
        },
      ],
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          text: ct.ch('c2'),
          value: dm.c2.burstDuration,
          unit: 's',
        },
      ],
    }),
    ct.headerTem('constellation4', {
      fields: [
        {
          text: stg('energyRegen'),
          value: dm.c4.energyRestore,
        },
      ],
    }),
    ct.condTem('constellation6', {
      value: condC6AfterBarrier,
      path: condC6AfterBarrierPath,
      name: ct.ch('refreshBarrier'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: c6_normal_dmg_,
            },
            {
              node: c6_charged_dmg_,
            },
            {
              node: c6_plunging_dmg_,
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
