import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import { enlightenedTalent } from '../enlightened'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1StacksArr,
  a1_plunging_critDMG_,
  a1_plunging_critRate_,
  burstC3,
  c2AfterSkill_atk_,
  c2Other_atk_disp,
  c6_enemyDefRed_,
  c6SkyladderUsesArr,
  c6Wave_critDMG_,
  condA1Stacks,
  condA1StacksPath,
  condA4HasStacks,
  condA4HasStacksPath,
  condC2AfterSkill,
  condC2AfterSkillPath,
  condC6DefRed,
  condC6DefRedPath,
  condC6SkyladderUses,
  condC6SkyladderUsesPath,
  condGrandAccordRes,
  condGrandAccordResPath,
  data,
  dm,
  dmgFormulas,
  en,
  grandAccord_enemyRes_,
  key,
  skillC5,
} = characterFormulas.Xianyun

const ct = charTemplates(key, en.isEnlightened)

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
          node: infoMut(dmgFormulas.skill.trailDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.firstLeapDmg, {
            name: ct.chg('skill.skillParams.1'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.secondLeapDmg, {
            name: ct.chg('skill.skillParams.1'),
            textSuffix: '(2)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.thirdLeapDmg, {
            name: ct.chg('skill.skillParams.1'),
            textSuffix: '(3)',
          }),
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('constellation2', {
      value: condC2AfterSkill,
      path: condC2AfterSkillPath,
      teamBuff: true,
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              node: c2AfterSkill_atk_,
            },
            {
              canShow: (data) => !!data.get(en.accord).value,
              node: infoMut(
                { ...c2Other_atk_disp },
                { name: ct.ch('enlightened.c2OtherAtk'), unit: '%' }
              ),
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
    ct.condTem('constellation6', {
      path: condC6SkyladderUsesPath,
      value: condC6SkyladderUses,
      name: ct.ch('c6Cond'),
      states: objKeyMap(c6SkyladderUsesArr, (uses) => ({
        name: `${uses}`,
        fields: [
          {
            node: infoMut(c6Wave_critDMG_, {
              name: ct.ch('wave_critDMG_'),
              unit: '%',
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
          node: infoMut(dmgFormulas.burst.instantDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.coordinatedDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.instantHeal, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.deviceHeal, {
            name: ct.chg('burst.skillParams.3'),
          }),
        },
        {
          text: st('interval'),
          value: dm.burst.deviceHealInterval,
          unit: 's',
          fixed: 1,
        },
        {
          text: stg('duration'),
          value: (data) =>
            dm.burst.duration +
            (data.get(en.accord).value ? dm.lockedPassive.burstDurationInc : 0),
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
    ct.condTem('passive2', {
      value: condA4HasStacks,
      path: condA4HasStacksPath,
      teamBuff: true,
      name: ct.ch('a4Cond'),
      states: {
        on: {
          fields: [
            {
              node: dmgFormulas.passive2.a4HasStacks_plunging_dmg_inc,
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      value: condA1Stacks,
      path: condA1StacksPath,
      teamBuff: true,
      name: ct.ch('a1Cond'),
      states: objKeyMap(a1StacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: a1_plunging_critRate_,
          },
          {
            node: a1_plunging_critDMG_,
          },
          {
            text: stg('duration'),
            value: dm.passive1.duration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  lockedPassive: enlightenedTalent(ct, key, 'yin', en, [
    ct.fieldsTem('lockedPassive', {
      canShow: en.accord,
      text: st('enlightened.accord'),
      fields: [
        {
          text: st('durationInc'),
          value: dm.lockedPassive.burstDurationInc,
          unit: 's',
        },
      ],
    }),
    ct.condTem('lockedPassive', {
      value: condGrandAccordRes,
      path: condGrandAccordResPath,
      teamBuff: true,
      canShow: equal(en.grandAccord, 1, en.isEnlightened),
      name: ct.ch('enlightened.grandAccordRes'),
      states: objKeyMap(allElementKeys, (ele) => ({
        name: ct.ch(`enlightened.ele.${ele}`),
        fields: [
          { node: grandAccord_enemyRes_[`${ele}_enemyRes_`] },
          {
            text: stg('duration'),
            value: dm.lockedPassive.grandAccordResDuration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.fieldsTem('constellation4', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.heal1, {
            name: ct.ch('c4Heal'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation4.heal2, {
            name: ct.ch('c4Heal'),
            textSuffix: '(2)',
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation4.heal3, {
            name: ct.ch('c4Heal'),
            textSuffix: '(3)',
          }),
        },
      ],
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condC6DefRed,
      path: condC6DefRedPath,
      teamBuff: true,
      canShow: en.accord,
      name: ct.ch('enlightened.c6DefRed'),
      states: {
        on: {
          fields: [
            { node: c6_enemyDefRed_ },
            {
              text: stg('duration'),
              value: dm.constellation6.defRedDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
