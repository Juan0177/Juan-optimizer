import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  tally,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0HighSpirits_skillBoost,
  a4MasterCryo_self_atk_,
  a4MasterCryo_team_atk_disp,
  burstC5,
  c2Blade_eleMasDisp,
  c6BurstMaster_critDMG_,
  c6Etch_critDMG_,
  condA0HighSpirits,
  condA0HighSpiritsPath,
  condA4MasterCryo,
  condA4MasterCryoPath,
  condC2Blade,
  condC2BladePath,
  condC6BurstMaster,
  condC6BurstMasterPath,
  condLockBuff,
  condLockBuffPath,
  condLockHomework,
  condLockHomeworkPath,
  condWillConsumed,
  condWillConsumedPath,
  data,
  dm,
  dmgFormulas,
  key,
  lockBuff_charged_dmg_,
  lockBuff_normal_dmg_,
  skillC3,
  willConsumed_burst_mult_,
  willConsumed_etch_mult_,
} = characterFormulas.Lohen

const ct = charTemplates(key)
const willConsumedArr = range(20, dm.skill.maxWill, 20)
const c1WillConsumedArr = range(
  20,
  dm.skill.maxWill * (1 + dm.constellation1.addlWillLimit),
  20
)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i > 4 ? i - 1 : i}`),
          multi: i === 2 ? 3 : undefined,
          textSuffix: i >= 4 ? `(${i - 3})` : undefined,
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
        ...dm.skill.hitArr.map((_, i) => ({
          node: infoMut(dmgFormulas.skill[i as 1 | 2 | 3 | 4 | 5], {
            name: ct.chg(`skill.skillParams.${i > 4 ? i - 1 : i}`),
            multi: i === 2 ? 3 : undefined,
            textSuffix: i >= 4 ? `(${i - 3})` : undefined,
          }),
        })),
        {
          node: infoMut(dmgFormulas.skill.chargedDmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.6'),
          value: dm.skill.castam,
        },
        {
          node: infoMut(dmgFormulas.skill.dmg, {
            name: stg('plunging.dmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.low, {
            name: stg('plunging.low'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.high, {
            name: stg('plunging.high'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.9'),
          value: dm.skill.msDuration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.etchDmg, {
            name: ct.chg('skill.skillParams.10'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      path: condWillConsumedPath,
      value: condWillConsumed,
      name: ct.ch('willConsumed'),
      states: (data) =>
        objKeyMap(
          data.get(input.constellation).value < 1
            ? willConsumedArr
            : c1WillConsumedArr,
          (will) => ({
            name: `${will}`,
            fields: [
              {
                node: infoMut(willConsumed_etch_mult_, {
                  name: ct.chg('skill.skillParams.11'),
                }),
              },
            ],
          })
        ),
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.burstDmg, {
            name: ct.chg('burst.skillParams.0'),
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
      path: condWillConsumedPath,
      value: condWillConsumed,
      name: ct.ch('willConsumed'),
      states: (data) =>
        objKeyMap(
          data.get(input.constellation).value < 1
            ? willConsumedArr
            : c1WillConsumedArr,
          (will) => ({
            name: `${will}`,
            fields: [
              {
                node: infoMut(willConsumed_burst_mult_, {
                  name: ct.chg('burst.skillParams.1'),
                }),
              },
            ],
          })
        ),
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condA4MasterCryoPath,
      value: condA4MasterCryo,
      name: ct.ch('a4Cond'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: a4MasterCryo_team_atk_disp,
            },
            {
              node: a4MasterCryo_self_atk_,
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
  ]),
  passive3: ct.talentTem('passive3', [
    ct.condTem('passive3', {
      path: condA0HighSpiritsPath,
      value: condA0HighSpirits,
      name: ct.ch('a0Cond'),
      states: {
        on: {
          fields: [
            {
              node: a0HighSpirits_skillBoost,
            },
          ],
        },
      },
    }),
  ]),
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
      path: condLockBuffPath,
      value: condLockBuff,
      canShow: equal(condLockHomework, 'on', greaterEq(tally.hexerei, 2, 1)),
      name: ct.ch('lockBuffCond'),
      states: {
        on: {
          fields: [
            {
              node: lockBuff_normal_dmg_,
            },
            {
              node: lockBuff_charged_dmg_,
            },
            {
              text: stg('duration'),
              value: dm.lockedPassive.duration,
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
          text: ct.ch('c1Text'),
          value: dm.constellation1.addlWillLimit * 100,
          unit: '%',
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.dmg, { name: st('dmg') }),
        },
      ],
    }),
    ct.condTem('constellation2', {
      path: condC2BladePath,
      value: condC2Blade,
      name: ct.ch('c2Cond'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: c2Blade_eleMasDisp,
            },
            {
              text: stg('duration'),
              value: dm.constellation2.duration,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: dm.constellation2.cd,
              unit: 's',
            },
          ],
        },
      },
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
          node: infoMut(c6Etch_critDMG_, { name: ct.ch('etch_critDMG_') }),
        },
      ],
    }),
    ct.condTem('constellation6', {
      path: condC6BurstMasterPath,
      value: condC6BurstMaster,
      name: ct.ch('c6Cond'),
      states: {
        on: {
          fields: [
            {
              node: c6BurstMaster_critDMG_,
            },
          ],
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
