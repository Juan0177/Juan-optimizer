import { range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { greaterEq, infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  condBurst,
  condBurstPath,
  condC1,
  condC1Path,
  condC2,
  condC2Path,
  condC6,
  condC6Path,
  data,
  dm,
  dmgFormulas,
  key,
  nodeA4Bonus,
  nodeC1Bonus,
  nodeC2AtkBonus,
  nodeC2SpdBonus,
  nodeC3,
  nodeC5,
  nodeC6DmgBonus,
  nodeC6SpdBonus,
} = characterFormulas.Diluc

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
          value: (data) =>
            data.get(input.asc).value >= 1
              ? `${dm.charged.stamina}/s - ${dm.passive1.stamReduction * 100}%`
              : `${dm.charged.stamina}/s`,
        },
        {
          text: ct.chg('auto.skillParams.7'),
          value: (data) =>
            data.get(input.asc).value >= 1
              ? `${dm.charged.duration}s + ${dm.passive1.duration}`
              : dm.charged.duration,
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
          node: infoMut(dmgFormulas.skill.firstHit, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.secondHit, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.thirdHit, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation4.secondHitBoost, {
            name: ct.ch('skillB.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation4.thirdHitBoost, {
            name: ct.ch('skillB.1'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.skill.cd,
        },
      ],
    },
    ct.condTem('constellation6', {
      value: condC6,
      path: condC6Path,
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              node: nodeC6DmgBonus,
            },
            {
              node: nodeC6SpdBonus,
            },
          ],
        },
      },
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.slashDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.dotDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.explosionDmg, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.5'),
          value: dm.burst.cost,
        },
      ],
    },
    ct.condTem('burst', {
      name: st('afterUse.burst'),
      value: condBurst,
      path: condBurstPath,
      states: {
        on: {
          fields: [
            {
              text: st('infusion.pyro'),
              variant: 'pyro',
            },
            {
              node: nodeA4Bonus,
            },
            {
              text: stg('duration'),
              value: (data) =>
                data.get(input.asc).value >= 4
                  ? `${dm.burst.duration} + ${dm.passive2.durationInc}`
                  : dm.burst.duration,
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
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      value: condC1,
      path: condC1Path,
      name: st('enemyGreaterPercentHP', {
        percent: dm.constellation1.hpThresh_ * 100,
      }),
      canShow: greaterEq(input.constellation, 1, 1),
      states: {
        on: {
          fields: [
            {
              node: nodeC1Bonus,
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      value: condC2,
      path: condC2Path,
      name: st('hitOp.self'),
      states: Object.fromEntries(
        range(1, dm.constellation2.maxStack).map((i) => [
          i,
          {
            name: st('stack', { count: i }),
            fields: [
              {
                node: nodeC2AtkBonus,
              },
              {
                node: nodeC2SpdBonus,
              },
            ],
          },
        ])
      ),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
