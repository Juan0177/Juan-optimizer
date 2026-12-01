import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, sum } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0_stellarconduct_baseDmg_,
  a1_cryo_enemyRes_,
  a1_electro_enemyRes_,
  a4StacksArr,
  a4_atkSPD_,
  a4_atk_,
  anchorOn,
  burstBattle_onField_dmg_,
  burstC3,
  burstDefense_atkDisp,
  c2SelfToastArr,
  c2SelfToast_dmgInc,
  c2Toast_dmgIncDisp,
  c6Battle_critDMG_,
  c6Battle_critRate_,
  c6Defense_dmg_Disp,
  c6_stellarconduct_specialDmg_,
  condA4Stacks,
  condA4StacksPath,
  condAnchor,
  condAnchorPath,
  condBurstEnh,
  condBurstEnhPath,
  condC2SelfToast,
  condC2SelfToastPath,
  condC2Toast,
  condC2ToastPath,
  condMaid,
  condMaidPath,
  condRadiance,
  condRadiancePath,
  data,
  dm,
  dmgFormulas,
  inBattle,
  inDefense,
  key,
  skillC5,
} = characterFormulas.Danica

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    { text: ct.chg('auto.fields.normal') },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 2 ? 2 : undefined,
        }),
      })),
    },
    { text: ct.chg('auto.fields.charged') },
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
    { text: ct.chg('auto.fields.plunging') },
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
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.coordDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        ...dm.skill.anchorHitArr.map((_, i) => ({
          node: infoMut(
            (dmgFormulas.skill as Record<string, any>)[`anchor${i}`],
            {
              name: ct.chg(`skill.skillParams.${5 + i}`),
              multi: i === 2 ? 2 : undefined,
            }
          ),
        })),
        {
          node: infoMut(dmgFormulas.skill.entryDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.onFieldDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shield, {
            name: stg('dmgAbsorption'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.electroShield, {
            name: st('dmgAbsorption.electro'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.9'),
          value: dm.skill.anchorDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.10'),
          value: dm.skill.entryCd,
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
      path: condAnchorPath,
      value: condAnchor,
      name: ct.ch('anchorCond'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: a1_electro_enemyRes_,
            },
            { node: a1_cryo_enemyRes_ },
            { node: c6_stellarconduct_specialDmg_ },
            {
              text: ct.chg('skill.skillParams.9'),
              value: dm.skill.anchorDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('skill', {
      path: condMaidPath,
      value: condMaid,
      name: ct.ch('maidCond'),
      teamBuff: true,
      states: {
        defense: {
          name: ct.ch('defenseMaid'),
          fields: [{ node: c6Defense_dmg_Disp }],
        },
        battle: {
          name: ct.ch('battleMaid'),
          fields: [{ node: c6Battle_critRate_ }, { node: c6Battle_critDMG_ }],
        },
      },
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.hit1Dmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.hit1ScDmg, {
            name: ct.ch('hit1ScDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.hit234Dmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.hit5Dmg, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.hit5ScDmg, {
            name: ct.ch('hit5ScDmg'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.6'),
          value: dm.burst.duration,
          unit: 's',
        },
        { text: stg('cd'), value: dm.burst.cd, unit: 's' },
        { text: stg('energyCost'), value: dm.burst.enerCost },
      ],
    },
    ct.condTem('burst', {
      path: condBurstEnhPath,
      value: condBurstEnh,
      name: ct.ch('burstEnhCond'),
      teamBuff: true,
      canShow: sum(inDefense, inBattle),
      states: {
        on: {
          fields: [
            { node: burstDefense_atkDisp },
            { node: burstBattle_onField_dmg_ },
            {
              text: ct.chg('burst.skillParams.6'),
              value: dm.burst.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.headerTem('passive1', {
      teamBuff: true,
      canShow: anchorOn,
      fields: [{ node: a1_electro_enemyRes_ }, { node: a1_cryo_enemyRes_ }],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.headerTem('passive2', {
      canShow: inDefense,
      fields: [{ node: a4_atk_ }],
    }),
    ct.condTem('passive2', {
      path: condA4StacksPath,
      value: condA4Stacks,
      name: ct.ch('a4Cond'),
      canShow: inBattle,
      states: objKeyMap(a4StacksArr, (n) => ({
        name: st('stack', { count: n }),
        fields: [{ node: infoMut(a4_atkSPD_, { path: 'atkSPD_' }) }],
      })),
    }),
  ]),
  passive3: ct.talentTem('passive3', [
    ct.headerTem('passive3', {
      teamBuff: true,
      fields: [
        {
          node: a0_stellarconduct_baseDmg_,
        },
      ],
    }),
    ct.condTem('passive3', {
      path: condRadiancePath,
      value: condRadiance,
      name: st('elementalReaction.polestar.inside'),
      teamBuff: true,
      states: {
        on: {
          fields: [{ text: st('elementalReaction.stellar.gainRadianceSc') }],
        },
      },
    }),
  ]),
  passive: ct.talentTem('passive'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.decreeDmg, {
            name: ct.ch('c2DecreeDmg'),
          }),
        },
      ],
    },
    ct.condTem('constellation2', {
      path: condC2ToastPath,
      value: condC2Toast,
      name: ct.ch('c2ToastCond'),
      teamBuff: true,
      states: { on: { fields: [{ node: c2Toast_dmgIncDisp }] } },
    }),
    ct.condTem('constellation2', {
      path: condC2SelfToastPath,
      value: condC2SelfToast,
      name: ct.ch('c2SelfToastCond'),
      canShow: inBattle,
      states: objKeyMap(c2SelfToastArr, (n) => ({
        name: st('stack', { count: n }),
        fields: [{ node: c2SelfToast_dmgInc }],
      })),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    {
      fields: [
        { node: c6_stellarconduct_specialDmg_ },
        { node: c6Defense_dmg_Disp },
      ],
    },
  ]),
}

export default new CharacterSheet(sheet, data)
