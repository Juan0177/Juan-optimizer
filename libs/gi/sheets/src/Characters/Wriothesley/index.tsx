import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1Stellarconduct_dmg_,
  a4EdictStacksArr,
  a4EdictStacks_atk_,
  autoC3,
  burstC5,
  c15Hit_lusterStellarconduct_dmg_,
  c1Luster_5hitStellarconduct_dmg_,
  c1Rebuke_dmg_,
  c2EdictStacks_burst_dmg_,
  c2EdictStacks_chargedAddlMult_,
  c2EdictStacks_hit3AddlMult_,
  c2EdictStacks_hit5AddlMult_,
  c2EdictStacks_lusterAddlMult_,
  c2EdictStacks_normalAddlMult_,
  c6ChillingRepellingLuster_critDMG_,
  c6ChillingRepellingLuster_critRate_,
  c6Rebuke_critDMG_,
  c6Rebuke_critRate_,
  condA4EdictStacks,
  condA4EdictStacksPath,
  condC15Hit,
  condC15HitPath,
  condC1Luster,
  condC1LusterPath,
  condLockRevelation,
  condLockRevelationPath,
  condLockStellarRadianceSc,
  condLockStellarRadianceScPath,
  data,
  dm,
  dmgFormulas,
  key,
} = characterFormulas.Wriothesley

const lockRevelation = equal(condLockRevelation, 'on', 1)

const ct = charTemplates(key, lockRevelation)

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
          value: dm.charged.stam,
        },
      ],
    },
    ct.headerTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.rebukeDmg, {
            name: ct.ch('rebukeDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.passive1.lusterDmg, {
            name: ct.ch('lusterDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.passive1.heal, { name: stg('healing') }),
        },
      ],
    }),
    ct.headerTem('constellation1', {
      fields: [
        {
          node: infoMut(c1Rebuke_dmg_, { name: ct.ch('rebuke_dmg_') }),
        },
      ],
    }),
    ct.headerTem('constellation6', {
      canShow: equal(
        condLockRevelation,
        'on',
        equal(condLockStellarRadianceSc, 'on', 1)
      ),
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.lusterDmg, {
            name: ct.ch('icicleDmg'),
          }),
        },
      ],
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.icicleDmg, {
            name: ct.ch('icicleDmg'),
          }),
        },
        {
          node: infoMut(c6Rebuke_critRate_, {
            name: ct.ch('rebuke_critRate_'),
          }),
        },
        {
          node: infoMut(c6Rebuke_critDMG_, { name: ct.ch('rebuke_critDMG_') }),
        },
        {
          node: infoMut(c6ChillingRepellingLuster_critRate_, {
            name: ct.ch('chillingRepellingLuster_critRate_'),
          }),
        },
        {
          node: infoMut(c6ChillingRepellingLuster_critDMG_, {
            name: ct.ch('chillingRepellingLuster_critDMG_'),
          }),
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
          node: infoMut(dmgFormulas.skill.hpCost, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        ...dm.normal.hitArr.map((_, i) => ({
          node: infoMut(
            dmgFormulas.skill[
              `enhanced_${i}` as keyof typeof dmgFormulas.skill
            ],
            {
              name: ct.chg(`auto.skillParams.${i}`),
              multi: i === 3 ? 2 : undefined,
            }
          ),
        })),
        {
          text: stg('duration'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.headerTem('passive1', {
      canShow: equal(
        condLockRevelation,
        'on',
        equal(condLockStellarRadianceSc, 'on', 1)
      ),
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.hit3, {
            name: ct.chg('auto.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.passive1.hit5, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
      ],
    }),
    ct.headerTem('constellation6', {
      canShow: equal(
        condLockRevelation,
        'on',
        equal(condLockStellarRadianceSc, 'on', 1)
      ),
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.hit5, {
            name: ct.ch('icicleDmg'),
          }),
        },
        {
          node: infoMut(c6ChillingRepellingLuster_critRate_, {
            name: ct.ch('chillingRepellingLuster_critRate_'),
          }),
        },
        {
          node: infoMut(c6ChillingRepellingLuster_critDMG_, {
            name: ct.ch('chillingRepellingLuster_critDMG_'),
          }),
        },
      ],
    }),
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
          node: infoMut(dmgFormulas.burst.bladeDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.bladeCd,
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
      fields: [
        {
          node: a1Stellarconduct_dmg_,
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      value: condA4EdictStacks,
      path: condA4EdictStacksPath,
      name: ct.ch('a4Cond'),
      states: objKeyMap(a4EdictStacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: a4EdictStacks_atk_,
          },
        ],
      })),
    }),
    ct.headerTem('constellation2', {
      canShow: unequal(condA4EdictStacks, undefined, 1),
      fields: [
        {
          node: c2EdictStacks_burst_dmg_,
        },
        {
          node: infoMut(c2EdictStacks_hit3AddlMult_, {
            name: ct.ch('hit3AddlMult'),
          }),
        },
        {
          node: infoMut(c2EdictStacks_hit5AddlMult_, {
            name: ct.ch('hit5AddlMult'),
          }),
        },
        {
          node: infoMut(c2EdictStacks_lusterAddlMult_, {
            name: ct.ch('lusterAddlMult'),
          }),
        },
        {
          node: infoMut(c2EdictStacks_normalAddlMult_, {
            name: ct.ch('normalAddlMult'),
          }),
        },
        {
          node: infoMut(c2EdictStacks_chargedAddlMult_, {
            name: ct.ch('chargedAddlMult'),
          }),
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  lockedPassive: ct.talentTem('lockedPassive', [
    ct.condTem('lockedPassive', {
      path: condLockRevelationPath,
      value: condLockRevelation,
      name: st('revelation.done'),
      states: {
        on: {
          fields: [
            {
              text: st('hexerei.talentEnhance'),
            },
          ],
        },
      },
    }),
    ct.condTem('lockedPassive', {
      path: condLockStellarRadianceScPath,
      value: condLockStellarRadianceSc,
      canShow: lockRevelation,
      name: st('elementalReaction.polestar.inside'),
      states: {
        on: {
          fields: [
            {
              text: st('elementalReaction.stellar.gainRadianceSc'),
            },
          ],
        },
      },
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      path: condC1LusterPath,
      value: condC1Luster,
      canShow: equal(
        condLockRevelation,
        'on',
        equal(condLockStellarRadianceSc, 'on', 1)
      ),
      name: ct.ch('c1LusterCond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(c1Luster_5hitStellarconduct_dmg_, {
                name: ct.ch('5Hit_stellarconduct_dmg_'),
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
    ct.condTem('constellation1', {
      path: condC15HitPath,
      value: condC15Hit,
      canShow: equal(
        condLockRevelation,
        'on',
        equal(condLockStellarRadianceSc, 'on', 1)
      ),
      name: ct.ch('c15HitCond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(c15Hit_lusterStellarconduct_dmg_, {
                name: ct.ch('luster_stellarconduct_dmg_'),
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
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: autoC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
