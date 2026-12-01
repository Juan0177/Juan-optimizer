import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  all_dmg_,
  atkSPD_,
  condA4,
  condA4Path,
  condC1,
  condC1Path,
  condC2,
  condC2Path,
  condC4,
  condC4Path,
  condElectroSigil,
  condElectroSigilPath,
  condLockC6Sigil,
  condLockC6SigilPath,
  condLockHomework,
  condLockHomeworkPath,
  condTheWolfWithin,
  condTheWolfWithinPath,
  critRate_,
  data,
  dm,
  dmgFormulas,
  electro_res_,
  enemyDefRed_,
  enerRechA4_,
  enerRechElectroSigil_,
  key,
  lockC6Sigil_critDMG_,
  lockC6Sigil_critRate_,
  lockHomework_hexerei,
  lock_burst_dmgInc,
  nodeC3,
  nodeC5,
} = characterFormulas.Razor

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
          node: infoMut(dmgFormulas.charged.spinningDmg, {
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
          value: dm.charged.stamina,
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
          text: ct.chg('skill.skillParams.5'),
          value: (data) =>
            data.get(input.asc).value >= 1
              ? dm.skill.pressCd - dm.skill.pressCd * dm.passive1.cdRed
              : dm.skill.pressCd,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.hold, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.6'),
          value: (data) =>
            data.get(input.asc).value >= 1
              ? dm.skill.holdCd - dm.skill.holdCd * dm.passive1.cdRed
              : dm.skill.holdCd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      // Electro Sigil
      value: condElectroSigil,
      path: condElectroSigilPath,
      name: ct.ch('electroSigil'),
      states: {
        ...objKeyMap(range(1, 3), (i) => ({
          name: st('stack', { count: i }),
          fields: [
            {
              node: enerRechElectroSigil_,
            },
            {
              text: ct.chg('skill.skillParams.4'),
              value: dm.skill.duration,
              unit: 's',
            },
            {
              text: ct.ch('electroSigilAbsorbed'),
              value: dm.skill.enerRegen * i,
            },
          ],
        })),
      },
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
          node: infoMut(dmgFormulas.burst.companionDmg1, {
            name: ct.ch('soulCompanion.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.companionDmg2, {
            name: ct.ch('soulCompanion.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.companionDmg3, {
            name: ct.ch('soulCompanion.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.companionDmg4, {
            name: ct.ch('soulCompanion.4'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.5'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.6'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('burst', {
      // The Wolf Within
      value: condTheWolfWithin,
      path: condTheWolfWithinPath,
      name: ct.chg('burst.description.3'),
      states: {
        on: {
          fields: [
            {
              node: atkSPD_,
            },
            {
              node: electro_res_,
            },
            {
              text: st('incInterRes'),
            },
            {
              text: st('immuneToElectroCharged'),
            },
            {
              text: ct.chg('burst.skillParams.4'),
              value: dm.burst.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      value: condA4,
      path: condA4Path,
      name: st('lessPercentEnergy', {
        percent: dm.passive2.enerThreshold * 100,
      }),
      states: {
        on: {
          fields: [
            {
              node: enerRechA4_,
            },
          ],
        },
      },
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
            {
              node: infoMut(lock_burst_dmgInc, { name: ct.ch('wolf_dmgInc') }),
            },
          ],
        },
      },
    }),
    ct.fieldsTem('lockedPassive', {
      fields: [
        {
          node: infoMut(dmgFormulas.lockedPassive.dmg, { name: st('dmg') }),
        },
        {
          text: stg('cd'),
          canShow: (data) => data.get(input.flags.isHexerei).value === 1,
          value: dm.lockedPassive.cd,
          unit: 's',
        },
      ],
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      value: condC1,
      path: condC1Path,
      name: st('getElementalOrbParticle'),
      states: {
        on: {
          fields: [
            {
              node: all_dmg_,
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
      name: st('enemyLessPercentHP', {
        percent: dm.constellation2.hpThreshold * 100,
      }),
      states: {
        on: {
          fields: [
            {
              node: critRate_,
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
    ct.condTem('constellation4', {
      value: condC4,
      path: condC4Path,
      teamBuff: true,
      name: ct.ch('opHitWithClawAndThunder'),
      states: {
        on: {
          fields: [
            {
              node: enemyDefRed_,
            },
            {
              text: stg('duration'),
              value: dm.constellation4.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.dmg, { name: st('dmg') }),
        },
        {
          text: ct.ch('electroSigilPerProc'),
          value: dm.constellation6.electroSigilGenerated,
        },
        {
          text: st('cooldown'),
          value: dm.constellation6.cd,
          unit: 's',
        },
      ],
    }),
    ct.condTem('constellation6', {
      path: condLockC6SigilPath,
      value: condLockC6Sigil,
      canShow: lockHomework_hexerei,
      name: ct.ch('c6LockCond'),
      states: {
        on: {
          fields: [
            {
              node: lockC6Sigil_critRate_,
            },
            {
              node: lockC6Sigil_critDMG_,
            },
            {
              text: stg('duration'),
              value: dm.constellation6.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
}

export default new CharacterSheet(sheet, data)
