import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1AfterOverload_electro_enemyRes_,
  a1AfterOverload_pyro_enemyRes_,
  a4AfterBall_atk_,
  burstC5,
  c6AfterHealStacksArr,
  c6AfterHeal_electro_dmg_,
  c6AfterHeal_pyro_dmg_,
  condA1AfterOverload,
  condA1AfterOverloadPath,
  condA4AfterBall,
  condA4AfterBallPath,
  condC6AfterHealStacks,
  condC6AfterHealStacksPath,
  data,
  dm,
  dmgFormulas,
  key,
  onlyPyroElectroTeam,
  skillC3,
} = characterFormulas.Chevreuse

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i > 2 ? i - 1 : i}`),
          textSuffix: i === 2 || i === 3 ? `(${i - 1})` : undefined,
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
          node: infoMut(dmgFormulas.skill.holdDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.ballDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.heal, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.bladeDmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.6'),
          value: dm.skill.bladeInterval,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('passive2', {
      value: condA4AfterBall,
      path: condA4AfterBallPath,
      teamBuff: true,
      // Pando TODO: target and input here both refer to the character the conditional belongs to in teambuffs tab, so this doesn't work
      // canShow: sum(
      //   equal(input.charEle, 'pyro', 1),
      //   equal(input.charEle, 'electro', 1)
      // ),
      name: ct.ch('a4CondName'),
      states: {
        on: {
          fields: [
            {
              node: a4AfterBall_atk_,
            },
            {
              text: stg('duration'),
              value: dm.passive2.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('constellation6', {
      value: condC6AfterHealStacks,
      path: condC6AfterHealStacksPath,
      teamBuff: true,
      name: ct.ch('c6CondName'),
      states: objKeyMap(c6AfterHealStacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: c6AfterHeal_pyro_dmg_,
          },
          {
            node: c6AfterHeal_electro_dmg_,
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

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.grenadeDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.shellDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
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
    ct.fieldsTem('passive1', {
      teamBuff: true,
      canShow: unequal(onlyPyroElectroTeam, 1, 1),
      fields: [
        {
          text: ct.ch('notPyroElectroTeam'),
        },
      ],
    }),
    ct.condTem('passive1', {
      value: condA1AfterOverload,
      path: condA1AfterOverloadPath,
      teamBuff: true,
      canShow: onlyPyroElectroTeam,
      name: st('reactionOp.overload'),
      states: {
        on: {
          fields: [
            {
              node: a1AfterOverload_pyro_enemyRes_,
            },
            {
              node: a1AfterOverload_electro_enemyRes_,
            },
            {
              text: stg('duration'),
              value: dm.passive1.duration,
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
    ct.fieldsTem('constellation2', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.dmg, { name: st('dmg') }),
        },
        {
          text: stg('cd'),
          value: dm.constellation2.cd,
          unit: 's',
        },
      ],
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.heal, {
            name: stg('healing'),
          }),
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
