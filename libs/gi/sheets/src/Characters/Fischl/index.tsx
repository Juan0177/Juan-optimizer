import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { equal, greaterEq, infoMut, input, sum } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  condLockC6Oz,
  condLockC6OzPath,
  condLockEcLc,
  condLockEcLcPath,
  condLockHomework,
  condLockHomeworkPath,
  condLockOverload,
  condLockOverloadPath,
  data,
  dm,
  dmgFormulas,
  key,
  lockEcLc_eleMasDisp,
  lockHomework_hexerei,
  lockOverload_atk_disp,
  nodeC3,
  nodeC5,
} = characterFormulas.Fischl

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
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.aimedCharged, {
            name: ct.chg('auto.skillParams.6'),
          }),
        },
      ],
    },
    ct.headerTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.aimedChargedOz, {
            name: ct.ch('a1Name'),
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
          node: infoMut(dmgFormulas.skill.ozDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.summonDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: (data: UIData) =>
            data.get(input.constellation).value >= 6
              ? dm.skill.duration + dm.constellation6.duration
              : dm.skill.duration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.headerTem('passive2', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive2.dmg, { name: ct.ch('a2Name') }),
        },
      ],
    }),
    ct.headerTem('constellation2', {
      canShow: greaterEq(input.constellation, 2, 1),
      fields: [
        {
          text: st('aoeInc'),
          value: 50,
          unit: '%',
        },
      ],
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.ozActiveCharDmg, {
            name: ct.ch('c6OzDmg'),
          }),
        },
      ],
    }),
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
          value: `${dm.burst.cd}`,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: `${dm.burst.enerCost}`,
        },
      ],
    },
    ct.headerTem('constellation4', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.burstAdditionalDmg, {
            name: ct.ch('c4AoeDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation4.burstRegen, {
            name: stg('healing'),
          }),
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1'),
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
      path: condLockOverloadPath,
      value: condLockOverload,
      teamBuff: true,
      canShow: lockHomework_hexerei,
      name: st('elementalReaction.team.overload'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(
                { ...lockOverload_atk_disp },
                {
                  path: 'atk_',
                }
              ),
            },
            {
              node: infoMut(
                { ...lockOverload_atk_disp },
                {
                  path: 'atk_',
                  isTeamBuff: true,
                }
              ),
            },
            {
              text: stg('duration'),
              value: dm.lockedPassive.atk_duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('lockedPassive', {
      path: condLockEcLcPath,
      value: condLockEcLc,
      teamBuff: true,
      canShow: lockHomework_hexerei,
      name: ct.ch('lockEcLcCond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(
                { ...lockEcLc_eleMasDisp },
                {
                  path: 'eleMas',
                }
              ),
            },
            {
              node: infoMut(
                { ...lockEcLc_eleMasDisp },
                {
                  path: 'eleMas',
                  isTeamBuff: true,
                }
              ),
            },
            {
              text: stg('duration'),
              value: dm.lockedPassive.eleMasDuration,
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
          node: infoMut(dmgFormulas.constellation1.dmg, {
            name: ct.ch('c1Name'),
          }),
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
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      path: condLockC6OzPath,
      value: condLockC6Oz,
      teamBuff: true,
      canShow: greaterEq(
        sum(equal(condLockOverload, 'on', 1), equal(condLockEcLc, 'on', 1)),
        1,
        lockHomework_hexerei
      ),
      name: ct.ch('c6Cond'),
      states: {
        on: {
          fields: [
            {
              text: ct.ch('c6Text'),
              value: dm.constellation6.lockIncrease_ * 100,
              unit: '%',
            },
            {
              text: stg('duration'),
              value: dm.constellation6.lockDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
