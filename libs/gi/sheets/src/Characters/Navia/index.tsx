import { ColorText } from '@genshin-optimizer/common/ui'
import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, naught, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1AfterSkill_charged_dmg_,
  a1AfterSkill_normal_dmg_,
  a1AfterSkill_plunging_dmg_,
  a4Element_atk_,
  burstC5,
  c2Shot_critRate_,
  c4AfterBurstHit_geo_enemyRes_,
  c6Shot_critDMG_,
  condA1AfterSkill,
  condA1AfterSkillPath,
  condC4AfterBurstHit,
  condC4AfterBurstHitPath,
  condShotsHit,
  condShotsHitPath,
  condSkillCharges,
  condSkillChargesPath,
  data,
  dm,
  dmgFormulas,
  excessSkillCharges_skill_dmg_,
  key,
  shotsHit_shot_mult_,
  skillC3,
  skillChargesArr,
  skillShotsFired,
} = characterFormulas.Navia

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
          node: infoMut(dmgFormulas.charged.cyclicDmg, {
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
          value: dm.charged.stam,
          unit: '/s',
        },
        {
          text: ct.chg('auto.skillParams.7'),
          value: dm.charged.duration,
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
    ct.condTem('passive1', {
      value: condA1AfterSkill,
      path: condA1AfterSkillPath,
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              text: <ColorText color="geo">{st('infusion.geo')}</ColorText>,
            },
            {
              node: a1AfterSkill_normal_dmg_,
            },
            {
              node: a1AfterSkill_charged_dmg_,
            },
            {
              node: a1AfterSkill_plunging_dmg_,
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

  skill: ct.talentTem('skill', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.totalShardDmg, {
            name: ct.ch('skillTotalShardDmg'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.1'),
          value: dm.skill.shrapnelDuration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.bladeDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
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
    ct.condTem('skill', {
      value: condSkillCharges,
      path: condSkillChargesPath,
      name: ct.ch('chargesCond'),
      states: objKeyMap(skillChargesArr, (charge) => ({
        name: `${charge}`,
        fields: [
          {
            node: infoMut(skillShotsFired, { name: ct.ch('shotsFired') }),
          },
          {
            canShow: (data) =>
              data.get(excessSkillCharges_skill_dmg_).value > 0,
            node: excessSkillCharges_skill_dmg_,
          },
        ],
      })),
    }),
    ct.condTem('skill', {
      value: condShotsHit,
      path: condShotsHitPath,
      name: ct.ch('shotsHitCond'),
      states: (data) =>
        objKeyMap(range(1, data.get(skillShotsFired).value), (shot) => ({
          name: `${shot}`,
          fields: [
            {
              node: infoMut(shotsHit_shot_mult_, {
                name: ct.ch('shot_mult_'),
                unit: '%',
              }),
            },
          ],
        })),
    }),
    ct.headerTem('constellation2', {
      canShow: unequal(condSkillCharges, undefined, 1),
      fields: [
        {
          node: infoMut(c2Shot_critRate_, { name: ct.ch('shot_critRate_') }),
        },
      ],
    }),
    ct.headerTem('constellation6', {
      canShow: unequal(c6Shot_critDMG_, naught, 1),
      fields: [
        {
          node: infoMut(c6Shot_critDMG_, { name: ct.ch('shot_critDMG_') }),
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
          node: infoMut(dmgFormulas.burst.supportDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.2'),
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
  passive2: ct.talentTem('passive2', [{ fields: [{ node: a4Element_atk_ }] }]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      value: condC4AfterBurstHit,
      path: condC4AfterBurstHitPath,
      name: st('hitOp.burst'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: c4AfterBurstHit_geo_enemyRes_,
            },
          ],
        },
      },
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
