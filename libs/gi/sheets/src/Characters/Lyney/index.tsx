import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a1_hatDmgInc,
  a4AffectedByPyro_dmg_,
  c2StacksArr,
  c2_critDMG_,
  c4_pyro_enemy_res_,
  condA1DrainHp,
  condA1DrainHpPath,
  condA4AffectedByPyro,
  condA4AffectedByPyroPath,
  condC2Stacks,
  condC2StacksPath,
  condC4Hit,
  condC4HitPath,
  condPropStacks,
  condPropStacksPath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeC3,
  nodeC5,
  propStacksArr,
} = characterFormulas.Lyney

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
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.fullyAimed, {
            name: ct.chg('auto.skillParams.7'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.prop, {
            name: ct.chg('auto.skillParams.8'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.hpCost, {
            name: ct.chg('auto.skillParams.9'),
          }),
        },
      ],
    },
    ct.headerTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.dmg, {
            name: ct.ch('c6Dmg'),
          }),
        },
      ],
    }),
    {
      text: ct.chg('auto.fields.grinMalkin'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.hatHp, {
            name: ct.chg('auto.skillParams.10'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.11'),
          value: dm.charged.hatDuration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.charged.pyrotechnic, {
            name: ct.chg('auto.skillParams.12'),
          }),
        },
      ],
    },
    ct.condTem('passive1', {
      value: condA1DrainHp,
      path: condA1DrainHpPath,
      name: ct.ch('a1CondName'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(a1_hatDmgInc, { name: ct.ch('hatDmgInc') }),
            },
            {
              text: stg('energyRegen'),
              value: 3,
            },
          ],
        },
      },
    }),
    {
      text: ct.chg('auto.fields.arkhe'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.spiritbreath, {
            name: ct.chg('auto.skillParams.13'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.14'),
          value: dm.charged.thornInterval,
          unit: 's',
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
    ct.condTem('skill', {
      value: condPropStacks,
      path: condPropStacksPath,
      name: ct.ch('propStacksUsed'),
      states: objKeyMap(propStacksArr, (stacks) => ({
        name: st('stack', { count: stacks }),
        fields: [
          {
            node: dmgFormulas.skill.skillDmgInc,
          },
          {
            node: infoMut(dmgFormulas.skill.hpRegen, {
              name: ct.chg('skill.skillParams.2'),
            }),
          },
        ],
      })),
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
          node: infoMut(dmgFormulas.burst.fireworkDmg, {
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

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      value: condA4AffectedByPyro,
      path: condA4AffectedByPyroPath,
      name: st('enemyAffected.pyro'),
      states: {
        on: {
          fields: [
            {
              node: a4AffectedByPyro_dmg_,
            },
          ],
        },
      },
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2StacksPath,
      value: condC2Stacks,
      name: st('timeOnField'),
      states: objKeyMap(c2StacksArr, (stacks) => ({
        name: st('seconds', { count: stacks * 2 }),
        fields: [
          {
            node: c2_critDMG_,
          },
        ],
      })),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      value: condC4Hit,
      path: condC4HitPath,
      name: st('hitOp.charged'),
      states: {
        on: {
          fields: [
            {
              node: c4_pyro_enemy_res_,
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
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
