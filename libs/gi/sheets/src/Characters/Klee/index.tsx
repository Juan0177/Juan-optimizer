import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { greaterEq, infoMut, tally, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  boomCharged_dmg_,
  condC2,
  condC2Path,
  condC6,
  condC6Path,
  condLockBadge,
  condLockBadgePath,
  condLockC1,
  condLockC1Path,
  condLockHomework,
  condLockHomeworkPath,
  data,
  dm,
  dmgFormulas,
  enemyDefRed_,
  key,
  lockBadgeArr,
  lockBadge_mult_,
  lockC1_atk_,
  lockC4_dmg_,
  lockC6_pyro_dmg_,
  lockHomework_hexerei,
  nodeC3,
  nodeC5,
  team_pyro_dmg_disp,
} = characterFormulas.Klee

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
            name: ct.chg('auto.skillParams.3'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.4'),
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
          node: infoMut(dmgFormulas.skill.jumptyDumptyDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.mineDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: `${dm.skill.mineDuration}`,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: `${dm.skill.cd}`,
          unit: 's',
        },
        {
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
          node: infoMut(dmgFormulas.burst.dmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.1'),
          value: `${dm.burst.duration}`,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: `${dm.burst.cd}`,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: `${dm.burst.enerCost}`,
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.dmg, { name: ct.ch('boomDmg') }),
        },
        {
          text: ct.ch('boomStam'),
          value: 0,
        },
        {
          node: infoMut(boomCharged_dmg_, { name: ct.ch('boom_dmg_') }),
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2'),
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
      path: condLockBadgePath,
      value: condLockBadge,
      name: ct.ch('lockedCond'),
      canShow: greaterEq(tally.hexerei, 2, lockHomework_hexerei),
      states: objKeyMap(lockBadgeArr, (badge) => ({
        name: `${badge}`,
        fields: [
          {
            node: infoMut(lockBadge_mult_, { name: ct.ch('boom_mult_') }),
          },
        ],
      })),
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.chainedReactionsDmg, {
            name: st('dmg'),
          }),
        },
      ],
    }),
    ct.condTem('constellation1', {
      path: condLockC1Path,
      value: condLockC1,
      teamBuff: true,
      name: ct.ch('c1Cond'),
      canShow: lockHomework_hexerei,
      states: {
        on: {
          fields: [
            {
              node: lockC1_atk_,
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
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      value: condC2,
      path: condC2Path,
      teamBuff: true,
      name: ct.ch('c2CondName'),
      canShow: unequal(condLockHomework, 'on', 1),
      states: {
        on: {
          fields: [
            {
              node: enemyDefRed_,
            },
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('constellation2', {
      value: condC2,
      path: condC2Path,
      teamBuff: true,
      name: st('hitOp.skill'),
      canShow: lockHomework_hexerei,
      states: {
        on: {
          fields: [
            {
              node: enemyDefRed_,
            },
            {
              text: stg('duration'),
              value: 10,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.fieldsTem('constellation4', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.sparklyExplosionDmg, {
            name: st('dmg'),
          }),
        },
        {
          node: lockC4_dmg_,
        },
      ],
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condC6,
      path: condC6Path,
      teamBuff: true,
      name: ct.ch('c6CondName'),
      states: {
        on: {
          fields: [
            {
              node: team_pyro_dmg_disp,
            },
            {
              node: lockC6_pyro_dmg_,
            },
            {
              text: stg('duration'),
              value: 25,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
}

export default new CharacterSheet(sheet, data)
