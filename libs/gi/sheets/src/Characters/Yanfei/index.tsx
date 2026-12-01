import { range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  afterBurst_charged_dmg_,
  burstC5,
  c2EnemyHp_critRate_,
  condAfterBurst,
  condAfterBurstPath,
  condC2EnemyHp,
  condC2EnemyHpPath,
  condP1Seals,
  condP1SealsPath,
  data,
  dm,
  dmgFormulas,
  elementKey,
  key,
  p1_pyro_dmg_,
  skillC3,
} = characterFormulas.Yanfei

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
        // TODO: Would probably be better as a conditional,
        // but can't make conditional states based on constellation value
        ...dm.charged.dmgArr.map((_, i) => ({
          node: infoMut(dmgFormulas.charged[i], {
            name: ct.ch(`charged.${i}`),
          }),
        })),
        {
          text: ct.chg('auto.skillParams.4'),
          // TODO: Should change this value based on how many seals, but can't do without conditional
          // charged attack. And its a bit execssive.
          value: dm.charged.stamina,
        },
        {
          text: st('staminaDec_'),
          value: dm.charged.sealStaminaRed_ * 100,
          textSuffix: ct.ch('perSeal'),
          unit: '%',
        },
        {
          text: ct.ch('maxSeals'),
          value: (data: UIData) =>
            data.get(input.constellation).value >= 6
              ? dm.charged.maxSeals + dm.c6.extraSeals
              : dm.charged.maxSeals,
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: dm.sealDuration,
          unit: 's',
        },
      ],
    },
    ct.condTem('passive1', {
      value: condP1Seals,
      path: condP1SealsPath,
      name: ct.ch('passive1.sealsConsumed'),
      states: (data) =>
        Object.fromEntries(
          range(1, data.get(input.constellation).value >= 6 ? 4 : 3).map(
            (seals) => [
              seals,
              {
                name: ct.ch(`seals.${seals}`),
                fields: [
                  {
                    node: p1_pyro_dmg_,
                  },
                  {
                    text: stg('duration'),
                    value: dm.passive1.duration,
                    unit: 's',
                  },
                ],
              },
            ]
          )
        ),
    }),
    ct.headerTem('passive2', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive2.dmg, {
            name: ct.ch('passive2.key'),
          }),
        },
        {
          node: infoMut(dmgFormulas.passive2.probabilistic_dmg, {
            name: ct.ch('passive2.key'),
            textSuffix: ct.ch('passive2.probabilisticSuffix'),
          }),
        },
      ],
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          text: ct.ch('c6.maxSealInc'),
          value: dm.c6.extraSeals,
        },
      ],
    }),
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
          node: infoMut(dmgFormulas.burst.dmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: ct.ch('burst.grantMax'),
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
      value: condAfterBurst,
      path: condAfterBurstPath,
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            {
              text: ct.chg('burst.skillParams.2'),
              value: dm.burst.sealInterval,
              unit: 's',
            },
            {
              node: afterBurst_charged_dmg_,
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
    {
      fields: [
        {
          text: ct.ch('c1.sealChargedStam_'),
          value: dm.c1.sealStaminaRed_ * -100,
          textSuffix: ct.ch('perSeal'),
          unit: '%',
        },
        {
          text: st('incInterRes'),
        },
      ],
    },
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      value: condC2EnemyHp,
      path: condC2EnemyHpPath,
      name: st('enemyLessPercentHP', { percent: dm.c2.hpThresh * 100 }),
      states: {
        on: {
          fields: [
            {
              node: c2EnemyHp_critRate_,
            },
          ],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.norm_shield, {
            name: stg('dmgAbsorption'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation4.pyro_shield, {
            name: st(`dmgAbsorption.${elementKey}`),
          }),
        },
        {
          text: stg('duration'),
          value: dm.c4.duration,
          unit: 's',
        },
      ],
    },
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
