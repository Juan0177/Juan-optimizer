import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  greaterEq,
  infoMut,
  input,
  prod,
  subscript,
  sum,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0SkillBoost,
  a4DeathStacksArr,
  a4DeathStacks_burst_mult_,
  a4DeathStacks_skillNormal_mult_,
  burstC3,
  burstSerpentOver,
  burstVoidAbsorb_normal_dmg_,
  c2_atk_,
  c2_inverted_atk_,
  c4DeathStacks_atk_,
  condA4DeathStacks,
  condA4DeathStacksPath,
  condBurstSerpentOver,
  condBurstSerpentOverPath,
  condBurstVoidAbsorb,
  condBurstVoidAbsorbPath,
  condC2AfterBurst,
  condC2AfterBurstPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC5,
} = characterFormulas.Skirk

const ct = charTemplates(key)
const burstVoidAbsorbArr = range(0, dm.burst.void_dmg_.length - 1)

const burstSerpentOver_burst_dmgIncDisp = prod(
  burstSerpentOver,
  subscript(input.total.burstIndex, dm.burst.serpentBonus, { unit: '%' }),
  a4DeathStacks_burst_mult_,
  sum(input.total.atk, prod(input.base.atk, c2_inverted_atk_))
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
          node: infoMut(dmgFormulas.charged.dmg, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: dm.charged.stam,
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
      fields: dm.skill.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.skill[i as 1 | 2 | 3 | 4], {
          name: ct.chg(`skill.skillParams.${i}`),
          multi: i === 2 || i === 3 ? 2 : undefined,
        }),
      })),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.chargedDmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.6'),
          value: dm.skill.charged.stam,
        },
      ],
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.dmg, {
            name: stg('plunging.dmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.low, {
            name: stg('plunging.low'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.high, {
            name: stg('plunging.high'),
          }),
        },
      ],
    },
    {
      fields: [
        {
          text: ct.chg('skill.skillParams.9'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.10'),
          value: dm.skill.maxSerpent,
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
          node: infoMut(dmgFormulas.burst.skillDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.finalDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.burst.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('burst', {
      path: condBurstSerpentOverPath,
      value: condBurstSerpentOver,
      name: ct.ch('burstSerpentCond'),
      states: (data) =>
        objKeyMap(
          range(
            1,
            dm.burst.maxSerpentFactor +
              (data.get(input.constellation).value >= 2
                ? dm.constellation2.addlSerpentFactor
                : 0)
          ),
          (stack) => ({
            name: st('points', { count: stack }),
            fields: [
              {
                node: infoMut(burstSerpentOver_burst_dmgIncDisp, {
                  path: 'burst_dmgInc',
                }),
              },
            ],
          })
        ),
    }),
    ct.fieldsTem('constellation2', {
      fields: [
        {
          text: ct.ch('c2AddlSerpentFactor'),
          value: dm.constellation2.addlSerpentFactor,
        },
      ],
    }),
    ct.condTem('burst', {
      path: condBurstVoidAbsorbPath,
      value: condBurstVoidAbsorb,
      name: ct.ch('burstVoidCond'),
      states: objKeyMap(burstVoidAbsorbArr, (stack) => ({
        name: `${stack}`,
        fields: [
          {
            node: burstVoidAbsorb_normal_dmg_,
          },
          {
            text: st('triggerQuota'),
            value: dm.burst.maxTriggers,
          },
          {
            text: stg('cd'),
            value: dm.burst.triggerCd,
            unit: 's',
            fixed: 1,
          },
        ],
      })),
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condA4DeathStacksPath,
      value: condA4DeathStacks,
      name: ct.ch('a4Cond'),
      states: objKeyMap(a4DeathStacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: infoMut(a4DeathStacks_skillNormal_mult_, {
              name: st('dmgMult.normal'),
            }),
          },
          {
            node: infoMut(a4DeathStacks_burst_mult_, {
              name: st('dmgMult.burst'),
            }),
          },
        ],
      })),
    }),
    ct.headerTem('constellation4', {
      canShow: greaterEq(
        input.asc,
        4,
        unequal(condA4DeathStacks, undefined, 1)
      ),
      fields: [{ node: c4DeathStacks_atk_ }],
    }),
  ]),
  passive3: ct.talentTem('passive3', [{ fields: [{ node: a0SkillBoost }] }]),
  constellation1: ct.talentTem('constellation1', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.dmg, { name: st('dmg') }),
        },
      ],
    },
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2AfterBurstPath,
      value: condC2AfterBurst,
      name: ct.ch('c2Cond'),
      states: {
        on: {
          fields: [
            {
              node: c2_atk_,
            },
            { text: ct.ch('c2Atk_blurb') },
            {
              text: stg('duration'),
              value: dm.constellation2.duration,
              unit: 's',
              fixed: 1,
            },
          ],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.burstDmg, {
            name: ct.ch('c6BurstDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation6.normalDmg, {
            name: ct.ch('c6NormalDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation6.chargedDmg, {
            name: ct.ch('c6ChargedDmg'),
          }),
        },
      ],
    },
  ]),
}
export default new CharacterSheet(sheet, data)
