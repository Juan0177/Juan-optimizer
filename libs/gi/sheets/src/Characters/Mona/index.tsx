import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  percent,
  tally,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  all_dmg_,
  charged_dmg_,
  condLockC2Charged,
  condLockC2Chargedpath,
  condLockHomework,
  condLockHomeworkPath,
  condLockStacks,
  condLockStacksPath,
  condOmen,
  condOmenPath,
  condPoS,
  condPoSPath,
  condRoC,
  condRoCPath,
  critRate_,
  data,
  dm,
  dmgFormulas,
  electrocharged_dmg_,
  key,
  lockC1_electrocharged_dmg_disp,
  lockC1_hydro_swirl_dmg_disp,
  lockC1_lunarcharged_dmg_disp,
  lockC1_lunarcrystallize_dmg_disp,
  lockC1_vaporize_dmg_disp,
  lockC2Charged_eleMas,
  lockC4OmenHex_critDMG_,
  lockC6Omen_charged_mult_,
  lockHomework_hexerei,
  lockStacksArr,
  lockStacks_vaporize_dmg_disp,
  lunarcharged_dmg_,
  lunarcrystallize_dmg_,
  nodeC3,
  nodeC5,
  swirl_dmg_,
  vaporize_dmg_,
} = characterFormulas.Mona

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
          node: infoMut(dmgFormulas.skill.dot, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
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
          text: ct.chg('burst.skillParams.0'),
          value: dm.burst.bubbleDuration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.burst.dmg, {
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
    ct.condTem('burst', {
      value: condOmen,
      path: condOmenPath,
      teamBuff: true,
      name: ct.ch('omen'),
      states: {
        on: {
          fields: [
            {
              node: all_dmg_,
            },
            {
              text: stg('duration'),
              value: (data) =>
                dm.burst.omenDuration[data.get(input.total.burstIndex).value],
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation4', {
      canShow: equal(condOmen, 'on', 1),
      teamBuff: true,
      fields: [
        {
          node: critRate_,
        },
        {
          node: lockC4OmenHex_critDMG_,
        },
      ],
    }),
    ct.headerTem('constellation6', {
      canShow: equal(condOmen, 'on', lockHomework_hexerei),
      fields: [
        {
          node: infoMut(lockC6Omen_charged_mult_, { name: ct.ch('ca_mult_') }),
        },
      ],
    }),
  ]),

  sprint: ct.talentTem('sprint', [
    {
      fields: [
        {
          text: st('activationStam'),
          value: dm.sprint.active_stam,
        },
        {
          text: st('stamDrain'),
          value: dm.sprint.drain_stam,
          unit: '/s',
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.dmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: stg('duration'),
          value: dm.passive1.phantomDuration,
          unit: 's',
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: dmgFormulas.passive2.hydro_dmg_,
        },
      ],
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
      path: condLockStacksPath,
      value: condLockStacks,
      teamBuff: true,
      canShow: greaterEq(tally.hexerei, 2, lockHomework_hexerei),
      name: ct.ch('lockStacksCond'),
      states: objKeyMap(lockStacksArr, (stack) => ({
        name: `${stack}`,
        fields: [
          {
            node: infoMut(lockStacks_vaporize_dmg_disp, {
              path: 'vaporize_dmg_',
              isTeamBuff: true,
            }),
          },
          {
            text: stg('duration'),
            value: dm.lockedPassive.duration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      value: condPoS,
      path: condPoSPath,
      teamBuff: true,
      name: ct.ch('hitOp.affectedByOmen'),
      states: {
        on: {
          fields: [
            {
              node: electrocharged_dmg_,
            },
            {
              node: lunarcharged_dmg_,
            },
            {
              node: swirl_dmg_,
            },
            {
              node: vaporize_dmg_,
            },
            {
              node: lunarcrystallize_dmg_,
            },
            {
              node: infoMut(percent(dm.constellation1.frozenExtension), {
                name: ct.ch('frozenDuration'),
                isTeamBuff: true,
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
    ct.headerTem('constellation1', {
      canShow: equal(condPoS, 'on', lockHomework_hexerei),
      teamBuff: true,
      fields: [
        {
          node: lockC1_electrocharged_dmg_disp,
        },
        {
          node: lockC1_lunarcharged_dmg_disp,
        },
        {
          node: lockC1_hydro_swirl_dmg_disp,
        },
        {
          node: lockC1_vaporize_dmg_disp,
        },
        {
          node: lockC1_lunarcrystallize_dmg_disp,
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condLockC2Chargedpath,
      value: condLockC2Charged,
      teamBuff: true,
      canShow: lockHomework_hexerei,
      name: st('hitOp.charged'),
      states: {
        on: {
          fields: [
            {
              node: lockC2Charged_eleMas,
            },
            {
              text: stg('duration'),
              value: dm.constellation2.eleMasDuration,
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
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condRoC,
      path: condRoCPath,
      name: ct.ch('uponSprint'),
      states: Object.fromEntries(
        range(1, 3).map((i) => [
          i,
          {
            name: st('seconds', { count: i }),
            fields: [
              { node: charged_dmg_ },
              {
                text: stg('duration'),
                value: dm.constellation6.duration,
                unit: 's',
              },
            ],
          },
        ])
      ),
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
