import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, greaterEq, infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  c1AfterSkillHit_hypersense_dmg_,
  c2BurstHitArr,
  c2BurstHitStack_electro_dmg_,
  c2Supersense_electro_dmg_,
  c6StacksArr,
  c6Stacks_atk_disp,
  condC1AfterSkillHit,
  condC1AfterSkillHitPath,
  condC2BurstHitStack,
  condC2BurstHitStackPath,
  condC2Supersense,
  condC2SupersensePath,
  condC6Stacks,
  condC6StacksPath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeC3,
  nodeC5,
} = characterFormulas.Ororon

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
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.fullyAimed, {
            name: ct.chg('auto.skillParams.4'),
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
          node: infoMut(dmgFormulas.burst.activationDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.soundwaveDmg, {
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
  ]),

  passive1: ct.talentTem('passive1', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.dmg, { name: st('dmg') }),
        },
      ],
    },
    ct.condTem('constellation1', {
      path: condC1AfterSkillHitPath,
      value: condC1AfterSkillHit,
      canShow: greaterEq(input.asc, 1, 1),
      name: st('hitOp.skill'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(c1AfterSkillHit_hypersense_dmg_, {
                name: ct.ch('hypersense_dmg_'),
              }),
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
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2SupersensePath,
      value: condC2Supersense,
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            {
              node: c2Supersense_electro_dmg_,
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
    ct.condTem('constellation2', {
      path: condC2BurstHitStackPath,
      value: condC2BurstHitStack,
      name: st('hitOp.burst'),
      canShow: equal(condC2Supersense, 'on', 1),
      states: objKeyMap(c2BurstHitArr, (hit) => ({
        name: st('times', { count: hit }),
        fields: [
          {
            node: c2BurstHitStack_electro_dmg_,
          },
        ],
      })),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.dmg, { name: st('dmg') }),
        },
      ],
    }),
    ct.condTem('constellation6', {
      path: condC6StacksPath,
      value: condC6Stacks,
      name: ct.ch('c6Cond'),
      teamBuff: true,
      states: objKeyMap(c6StacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: c6Stacks_atk_disp,
          },
          {
            text: stg('duration'),
            value: dm.constellation6.duration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
