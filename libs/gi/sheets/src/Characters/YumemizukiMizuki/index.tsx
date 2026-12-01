import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a4Phec_eleMas,
  burstC5,
  c1Awaiting_stellarswirl_dmgInc,
  c1Awaiting_swirl_dmgInc,
  c2Dream_dmg_disp,
  c2Dream_res_,
  c6Dream_stellarswirl_critDMG_,
  c6Dream_stellarswirl_critRate_,
  c6Dream_swirlCritDMG_,
  c6Dream_swirlCritRate_,
  c6_critDMG_,
  c6_critRate_,
  condA4Phec,
  condA4PhecPath,
  condC1Awaiting,
  condC1AwaitingPath,
  condLockRevelation,
  condLockRevelationPath,
  condLockStellarRadiance,
  condLockStellarRadiancePath,
  condSkillDream,
  condSkillDreamPath,
  data,
  dm,
  dmgFormulas,
  key,
  lockDream_eleMas,
  skillC3,
  skillDream_stellarswirl_dmg_,
  skillDream_swirl_dmg_,
} = characterFormulas.YumemizukiMizuki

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
          node: infoMut(dmgFormulas.skill.skillDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.contDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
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
    ct.condTem('skill', {
      path: condSkillDreamPath,
      value: condSkillDream,
      teamBuff: true,
      name: ct.ch('skillCond'),
      canShow: equal(input.activeCharKey, key, 1),
      states: {
        on: {
          fields: [
            {
              node: skillDream_swirl_dmg_,
            },
            {
              node: skillDream_stellarswirl_dmg_,
            },
          ],
        },
      },
    }),
    ct.headerTem('lockedPassive', {
      canShow: equal(condSkillDream, 'on', equal(input.activeCharKey, key, 1)),
      teamBuff: true,
      fields: [
        {
          node: lockDream_eleMas,
        },
      ],
    }),
    ct.headerTem('constellation2', {
      canShow: equal(condSkillDream, 'on', equal(input.activeCharKey, key, 1)),
      teamBuff: true,
      fields: [
        ...Object.values(c2Dream_dmg_disp).map((node) => ({ node })),
        ...Object.values(c2Dream_res_).map((node) => ({ node })),
      ],
    }),
    ct.headerTem('constellation6', {
      canShow: equal(condSkillDream, 'on', equal(input.activeCharKey, key, 1)),
      teamBuff: true,
      fields: [
        {
          node: c6Dream_swirlCritRate_,
        },
        {
          node: c6Dream_swirlCritDMG_,
        },
        {
          node: c6Dream_stellarswirl_critRate_,
        },
        {
          node: c6Dream_stellarswirl_critDMG_,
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
          node: infoMut(dmgFormulas.burst.shockwaveDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.snackHeal, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          text: stg('duration'),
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
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      value: condA4Phec,
      path: condA4PhecPath,
      teamBuff: true,
      name: ct.ch('a4Cond'),
      states: {
        on: {
          fields: [
            {
              node: a4Phec_eleMas,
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
  passive3: ct.talentTem('passive3'),
  lockedPassive: ct.talentTem('lockedPassive', [
    ct.condTem('lockedPassive', {
      path: condLockRevelationPath,
      value: condLockRevelation,
      teamBuff: true,
      name: st('revelation.done'),
      states: {
        on: {
          fields: [
            {
              text: st('hexerei.talentEnhance'),
            },
            {
              node: infoMut(dmgFormulas.lockedPassive.skillContDmg, {
                name: ct.chg('skill.skillParams.1'),
              }),
            },
            {
              node: infoMut(dmgFormulas.lockedPassive.skillContSsDmg, {
                name: st('otherDmg.stellarswirl'),
              }),
            },
          ],
        },
      },
    }),
    ct.condTem('lockedPassive', {
      path: condLockStellarRadiancePath,
      value: condLockStellarRadiance,
      teamBuff: true,
      canShow: equal(condLockRevelation, 'on', 1),
      name: st('elementalReaction.stellarswirl'),
      states: {
        ss: {
          fields: [
            {
              text: st('elementalReaction.stellar.gainRadianceSs'),
            },
            {
              text: stg('duration'),
              value: 8,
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
          node: infoMut(dmgFormulas.constellation1.dmg, { name: st('dmg') }),
        },
        {
          node: infoMut(dmgFormulas.constellation1.ssDmg, {
            name: st('otherDmg.stellarswirl'),
          }),
        },
      ],
    }),
    ct.condTem('constellation1', {
      value: condC1Awaiting,
      path: condC1AwaitingPath,
      teamBuff: true,
      name: ct.ch('c1Cond'),
      states: {
        on: {
          fields: [
            {
              node: c1Awaiting_swirl_dmgInc,
            },
            {
              node: c1Awaiting_stellarswirl_dmgInc,
            },
            {
              text: stg('duration'),
              value: dm.constellation1.duration,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: dm.constellation1.cd,
              unit: 's',
              fixed: 1,
            },
            {
              text: st('triggerQuota'),
              value: 1,
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.heal, {
            name: stg('healing'),
          }),
        },
      ],
    },
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    {
      fields: [
        {
          node: c6_critRate_,
        },
        {
          node: c6_critDMG_,
        },
      ],
    },
  ]),
}
export default new CharacterSheet(sheet, data)
