import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, greaterEq, infoMut, tally } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0_lunar_baseDmg_obj,
  a1StacksArr,
  a1Stacks_critRate_,
  burstC5,
  burstDomain_lunar_dmg_obj,
  c1_lunar_specialDmg_obj,
  c2Brilliance_hp_,
  c2Lunarbloom_eleMasDisp,
  c2Lunarcharged_atkDisp,
  c2Lunarcrystallize_defDisp,
  c2_lunar_specialDmg_obj,
  c3_lunar_specialDmg_obj,
  c4Buff_lunarbloom_dmgInc,
  c4Buff_lunarcharged_dmgInc,
  c4Buff_lunarcrystallize_dmgInc,
  c4_lunar_specialDmg_obj,
  c5_lunar_specialDmg_obj,
  c6_dendro_critDMG_,
  c6_electro_critDMG_,
  c6_geo_critDMG_,
  c6_hydro_critDMG_,
  c6_lunar_specialDmg_obj,
  condA1Stacks,
  condA1StacksPath,
  condBurstDomain,
  condBurstDomainPath,
  condC2Brilliance,
  condC2BrilliancePath,
  condC2Lunarbloom,
  condC2LunarbloomPath,
  condC2Lunarcharged,
  condC2LunarchargedPath,
  condC2Lunarcrystallize,
  condC2LunarcrystallizePath,
  condC4Buff,
  condC4BuffPath,
  condC6Lunarbloom,
  condC6LunarbloomPath,
  condC6Lunarcharged,
  condC6LunarchargedPath,
  condC6Lunarcrystallize,
  condC6LunarcrystallizePath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
} = characterFormulas.Columbina

const ct = charTemplates(key)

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
        {
          node: infoMut(dmgFormulas.charged.dewDmg, {
            name: ct.chg('auto.skillParams.5'),
          }),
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
          node: infoMut(dmgFormulas.skill.continuousDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.lunarchargedDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.lunarbloomDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.lunarcrystallizeDmg, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        { text: ct.chg('skill.skillParams.5'), value: dm.skill.maxGrav },
        {
          text: ct.chg('skill.skillParams.6'),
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
          text: ct.chg('burst.skillParams.2'),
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
    ct.condTem('burst', {
      path: condBurstDomainPath,
      value: condBurstDomain,
      name: st('activeCharField'),
      teamBuff: true,
      states: {
        on: {
          fields: Object.values(burstDomain_lunar_dmg_obj).map((node) => ({
            node,
          })),
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      path: condA1StacksPath,
      value: condA1Stacks,
      name: st('stacks'),
      states: objKeyMap(a1StacksArr, (s) => ({
        name: `${s}`,
        fields: [
          {
            node: a1Stacks_critRate_,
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
  passive3: ct.talentTem('passive3', [
    ct.headerTem('passive3', {
      teamBuff: true,
      fields: Object.values(a0_lunar_baseDmg_obj).map((node) => ({ node })),
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.shield, {
            name: st('dmgAbsorption.none'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation1.shieldHydro, {
            name: st('dmgAbsorption.hydro'),
          }),
        },
      ],
    }),
    ct.headerTem('constellation1', {
      teamBuff: true,
      fields: Object.entries(c1_lunar_specialDmg_obj).map(([k, node]) => ({
        node: infoMut(node, { path: k, isTeamBuff: true }),
      })),
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2BrilliancePath,
      value: condC2Brilliance,
      teamBuff: true,
      name: ct.ch('c2BrillianceCond'),
      states: {
        on: {
          fields: [
            {
              node: c2Brilliance_hp_,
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
    ct.condTem('constellation2', {
      teamBuff: true,
      canShow: equal(condC2Brilliance, 'on', greaterEq(tally.moonsign, 2, 1)),
      states: {
        lunarcharged: {
          path: condC2LunarchargedPath,
          value: condC2Lunarcharged,
          name: ct.ch('c2lunarchargedCond'),
          fields: [],
        },
        lunarbloom: {
          path: condC2LunarbloomPath,
          value: condC2Lunarbloom,
          name: ct.ch('c2lunarbloomCond'),
          fields: [],
        },
        lunarcrystallize: {
          path: condC2LunarcrystallizePath,
          value: condC2Lunarcrystallize,
          name: ct.ch('c2lunarcrystallizeCond'),
          fields: [],
        },
      },
    }),
    ct.fieldsTem('constellation2', {
      teamBuff: true,
      fields: [
        {
          node: c2Lunarcharged_atkDisp,
        },
        {
          node: c2Lunarbloom_eleMasDisp,
        },
        {
          node: c2Lunarcrystallize_defDisp,
        },
      ],
    }),
    ct.headerTem('constellation2', {
      teamBuff: true,
      fields: Object.entries(c2_lunar_specialDmg_obj).map(([k, node]) => ({
        node: infoMut(node, { path: k, isTeamBuff: true }),
      })),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
    ct.headerTem('constellation3', {
      teamBuff: true,
      fields: Object.entries(c3_lunar_specialDmg_obj).map(([k, node]) => ({
        node: infoMut(node, { path: k, isTeamBuff: true }),
      })),
    }),
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      path: condC4BuffPath,
      value: condC4Buff,
      name: ct.ch('c4Cond'),
      states: {
        on: {
          fields: [
            {
              node: c4Buff_lunarcharged_dmgInc,
            },
            {
              node: c4Buff_lunarbloom_dmgInc,
            },
            {
              node: c4Buff_lunarcrystallize_dmgInc,
            },
            {
              text: stg('cd'),
              value: dm.constellation4.cd,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation4', {
      teamBuff: true,
      fields: Object.entries(c4_lunar_specialDmg_obj).map(([k, node]) => ({
        node: infoMut(node, { path: k, isTeamBuff: true }),
      })),
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
    ct.headerTem('constellation5', {
      teamBuff: true,
      fields: Object.entries(c5_lunar_specialDmg_obj).map(([k, node]) => ({
        node: infoMut(node, { path: k, isTeamBuff: true }),
      })),
    }),
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      teamBuff: true,
      states: {
        lunarcharged: {
          path: condC6LunarchargedPath,
          value: condC6Lunarcharged,
          name: ct.ch('c6lunarchargedCond'),
          fields: [],
        },
        lunarbloom: {
          path: condC6LunarbloomPath,
          value: condC6Lunarbloom,
          name: ct.ch('c6lunarbloomCond'),
          fields: [],
        },
        lunarcrystallize: {
          path: condC6LunarcrystallizePath,
          value: condC6Lunarcrystallize,
          name: ct.ch('c6lunarcrystallizeCond'),
          fields: [],
        },
      },
    }),
    ct.fieldsTem('constellation6', {
      teamBuff: true,
      fields: [
        {
          node: c6_hydro_critDMG_,
        },
        {
          node: c6_electro_critDMG_,
        },
        {
          node: c6_dendro_critDMG_,
        },
        {
          node: c6_geo_critDMG_,
        },
        {
          text: stg('duration'),
          value: dm.constellation6.duration,
          unit: 's',
        },
      ],
    }),
    ct.headerTem('constellation6', {
      teamBuff: true,
      fields: Object.entries(c6_lunar_specialDmg_obj).map(([k, node]) => ({
        node: infoMut(node, { path: k, isTeamBuff: true }),
      })),
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
