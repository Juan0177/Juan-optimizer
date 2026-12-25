import { ColorText } from '@genshin-optimizer/common/ui'
import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { absorbableEle } from '@genshin-optimizer/gi/consts'
import {
  greaterEq,
  infoMut,
  input,
  tally,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  asc1Disp,
  asc4Disp,
  c6Bonus,
  c6LockBonus,
  condAbsorption,
  condAbsorptionPath,
  condLockAfterBurst,
  condLockAfterBurstPath,
  condLockAfterSkill,
  condLockAfterSkillPath,
  condLockHomework,
  condLockHomeworkPath,
  condSkillHitOpponent,
  condSkillHitOpponentPath,
  condSwirlPaths,
  condSwirls,
  data,
  dm,
  dmgFormulas,
  key,
  lockAfterBurst_burst_dmg_,
  lockAfterBurst_charged_dmg_,
  lockAfterBurst_normal_dmg_,
  lockAfterBurst_plunging_dmg_,
  lockAfterBurst_skill_dmg_,
  lockAfterSkill_burst_dmg_,
  lockAfterSkill_charged_dmg_,
  lockAfterSkill_normal_dmg_,
  lockAfterSkill_plunging_dmg_,
  lockAfterSkill_skill_dmg_,
  lockHomework_hexerei,
  nodeC3,
  nodeC5,
} = characterFormulas.Sucrose

const ct = charTemplates(key, lockHomework_hexerei)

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
          node: infoMut(dmgFormulas.skill.press, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.1'),
          value: dm.skill.cd,
          unit: 's',
        },
        {
          canShow: (data) => data.get(input.constellation).value >= 1,
          text: st('charges'),
          value: 2,
        },
      ],
    },
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.dot, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: (data) =>
            data.get(input.constellation).value >= 2
              ? `${dm.burst.duration}s + 2`
              : dm.burst.duration,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('burst', {
      // Absorption
      value: condAbsorption,
      path: condAbsorptionPath,
      name: st('eleAbsor'),
      states: Object.fromEntries(
        absorbableEle.map((eleKey) => [
          eleKey,
          {
            name: (
              <ColorText color={eleKey}>{stg(`element.${eleKey}`)}</ColorText>
            ),
            fields: [
              {
                node: infoMut(
                  dmgFormulas.burst[eleKey as keyof typeof dmgFormulas.burst],
                  {
                    name: ct.chg('burst.skillParams.1'),
                  }
                ),
              },
            ],
          },
        ])
      ),
    }),
    ct.condTem('constellation6', {
      // Absorption teambuff for C6
      teamBuff: true,
      value: condAbsorption,
      path: condAbsorptionPath,
      name: st('eleAbsor'),
      states: Object.fromEntries(
        absorbableEle.map((eleKey) => [
          eleKey,
          {
            name: (
              <ColorText color={eleKey}>{stg(`element.${eleKey}`)}</ColorText>
            ),
            fields: [
              ...Object.entries(c6Bonus).map(([k, n]) => ({
                node: infoMut(n, { path: k, isTeamBuff: true }),
              })),
              ...Object.entries(c6LockBonus).map(([k, n]) => ({
                node: infoMut(n, { path: k, isTeamBuff: true }),
              })),
            ],
          },
        ])
      ),
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      // Swirl Element
      teamBuff: true,
      states: objKeyMap(absorbableEle, (ele) => ({
        path: condSwirlPaths[ele],
        value: condSwirls[ele],
        name: st(`swirlReaction.${ele}`),
        fields: [
          {
            node: infoMut(asc1Disp, {
              path: 'eleMas',
              isTeamBuff: true,
            }),
          },
          {
            text: st(`effectDuration.${ele}`),
            value: dm.passive1.duration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      // Swirl element
      teamBuff: true,
      value: condSkillHitOpponent,
      path: condSkillHitOpponentPath,
      name: st('hitOp.skillOrBurst'),
      states: {
        hit: {
          fields: [
            {
              node: asc4Disp,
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
    ct.fieldsTem('passive2', {
      canShow: unequal(condSkillHitOpponent, 'hit', 1),
      fields: [{ node: dmgFormulas.passive2.asc4OptNode }],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  lockedPassive: ct.talentTem('lockedPassive', [
    ct.condTem('lockedPassive', {
      path: condLockHomeworkPath,
      value: condLockHomework,
      teamBuff: true,
      name: st('hexerei.homeworkDone'),
      states: {
        on: {
          fields: [
            {
              text: st('hexerei.becomeHexerei', {
                val: `$t(charNames_gen:${key})`,
              }),
            },
            {
              text: st('hexerei.talentEnhance'),
            },
          ],
        },
      },
    }),
    ct.condTem('lockedPassive', {
      path: condLockAfterSkillPath,
      value: condLockAfterSkill,
      teamBuff: true,
      canShow: greaterEq(tally.hexerei, 2, lockHomework_hexerei),
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              node: lockAfterSkill_normal_dmg_,
            },
            {
              node: lockAfterSkill_charged_dmg_,
            },
            {
              node: lockAfterSkill_plunging_dmg_,
            },
            {
              node: lockAfterSkill_skill_dmg_,
            },
            {
              node: lockAfterSkill_burst_dmg_,
            },
            {
              text: stg('duration'),
              value: dm.lockedPassive.smallDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('lockedPassive', {
      path: condLockAfterBurstPath,
      value: condLockAfterBurst,
      teamBuff: true,
      canShow: greaterEq(tally.hexerei, 2, lockHomework_hexerei),
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            {
              node: lockAfterBurst_normal_dmg_,
            },
            {
              node: lockAfterBurst_charged_dmg_,
            },
            {
              node: lockAfterBurst_plunging_dmg_,
            },
            {
              node: lockAfterBurst_skill_dmg_,
            },
            {
              node: lockAfterBurst_burst_dmg_,
            },
            {
              text: stg('duration'),
              value: dm.lockedPassive.largeDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          text: st('addlCharges'),
          value: 1,
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2'),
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
