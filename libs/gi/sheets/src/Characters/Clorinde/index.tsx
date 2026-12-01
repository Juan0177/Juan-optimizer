import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1ReactionsArr,
  a1Reactions_burst_dmgInc,
  a1Reactions_normal_dmgInc,
  a4BondChangesArr,
  a4BondChanges_critRate_,
  burstC5,
  c4BondPercentArr,
  c4_burst_dmg_,
  c6AfterSkill_critDMG_,
  c6AfterSkill_critRate_,
  condA1Reactions,
  condA1ReactionsPath,
  condA4BondChanges,
  condA4BondChangesPath,
  condC4BondPercent,
  condC4BondPercentPath,
  condC6AfterSkill,
  condC6AfterSkillPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
} = characterFormulas.Clorinde

const ct = charTemplates(key)

const autoMultis: Record<number, number> = {
  2: 2,
  3: 3,
}
const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: autoMultis[i],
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
      fields: [
        {
          node: infoMut(dmgFormulas.skill.normalDmg, {
            name: ct.chg('skill.skillParams.0'),
            textSuffix: st('level', { count: 1 }),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.piercingDmg, {
            name: ct.chg('skill.skillParams.0'),
            textSuffix: st('level', { count: 2 }),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.thrust1Dmg, {
            name: ct.chg('skill.skillParams.2'),
            textSuffix: st('level', { count: 1 }),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.thrust2Dmg, {
            name: ct.chg('skill.skillParams.2'),
            textSuffix: st('level', { count: 2 }),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.thrust3Dmg, {
            name: ct.chg('skill.skillParams.2'),
            textSuffix: st('level', { count: 3 }),
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          textSuffix: st('level', { count: 2 }),
          value: dm.skill.thrust2Heal * 100,
          unit: st('bond.percentOf'),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          textSuffix: st('level', { count: 3 }),
          value: dm.skill.thrust3Heal * 100,
          unit: st('bond.percentOf'),
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: (data: UIData) =>
            data.get(input.asc).value >= 4
              ? dm.passive2.bondHealConvert * 100
              : dm.skill.bondHealConvert * 100,
          unit: '%',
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
          text: stg('duration'),
          value: dm.skill.duration,
          unit: 's',
          fixed: 1,
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('constellation6', {
      value: condC6AfterSkill,
      path: condC6AfterSkillPath,
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              node: c6AfterSkill_critRate_,
            },
            {
              node: c6AfterSkill_critDMG_,
            },
            {
              text: stg('duration'),
              value: dm.constellation6.critDuration,
              unit: 's',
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
          node: infoMut(dmgFormulas.burst.skillDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.1'),
          value: (data: UIData) =>
            dm.burst.bond[data.get(input.total.burstIndex).value] * 100,
          unit: '%',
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
    ct.condTem('constellation4', {
      path: condC4BondPercentPath,
      value: condC4BondPercent,
      name: st('bond.current'),
      states: objKeyMap(c4BondPercentArr, (bond) => ({
        name: `${bond}%`,
        fields: [
          {
            node: c4_burst_dmg_,
          },
        ],
      })),
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      value: condA1Reactions,
      path: condA1ReactionsPath,
      name: st('teamHitOp.electroReaction'),
      states: objKeyMap(a1ReactionsArr, (stack) => ({
        name: st('times', { count: stack }),
        fields: [
          {
            node: a1Reactions_normal_dmgInc,
          },
          {
            node: a1Reactions_burst_dmgInc,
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
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      value: condA4BondChanges,
      path: condA4BondChangesPath,
      name: st('bond.changes'),
      states: objKeyMap(a4BondChangesArr, (stack) => ({
        name: st('times', { count: stack }),
        fields: [
          {
            node: a4BondChanges_critRate_,
          },
          {
            text: stg('duration'),
            value: dm.passive2.duration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.dmg, { name: st('dmg') }),
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2'),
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
          node: infoMut(dmgFormulas.constellation6.dmg, { name: st('dmg') }),
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
