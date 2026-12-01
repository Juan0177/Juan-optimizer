import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  greaterEq,
  infoMut,
  input,
  min,
  percent,
  prod,
  tally,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0_lunarbloom_baseDmg_,
  a1AfterSkill_bloom_critDMG_,
  a1AfterSkill_bloom_critDMG_inactive,
  a1AfterSkill_bloom_critRate_,
  a1AfterSkill_burgeon_critDMG_,
  a1AfterSkill_burgeon_critDMG_inactive,
  a1AfterSkill_burgeon_critRate_,
  a1AfterSkill_hyperbloom_critDMG_,
  a1AfterSkill_hyperbloom_critDMG_inactive,
  a1AfterSkill_hyperbloom_critRate_,
  a1AfterSkill_lunarBloom_critDMG_,
  a1AfterSkill_lunarBloom_critRate_,
  a4_skill_dmg_,
  burstC3,
  burstPaleHymn_bloom_dmgInc,
  burstPaleHymn_burgeon_dmgInc,
  burstPaleHymn_hyperbloom_dmgInc,
  burstPaleHymn_lunarbloom_dmgInc,
  c2Ascendant_lunarbloom_dmg_,
  c2PaleHymn_bloom_dmgInc,
  c2PaleHymn_burgeon_dmgInc,
  c2PaleHymn_hyperbloom_dmgInc,
  c2PaleHymn_lunarbloom_dmgInc,
  c6Ascendant_lunarbloom_specialDmg_,
  condA1AfterSkill,
  condA1AfterSkillPath,
  condBurstPaleHymn,
  condBurstPaleHymnPath,
  condSkillAfterHit,
  condSkillAfterHitPath,
  condSkillVerdantDew,
  condSkillVerdantDewPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillAfterHit_dendro_res_,
  skillAfterHit_hydro_res_,
  skillC5,
  skillVerdantDewArr,
} = characterFormulas.Lauma

const ct = charTemplates(key)
const a4_charged_cdRed_ = greaterEq(
  input.asc,
  4,
  min(
    prod(percent(dm.passive2.charged_cdRed_), input.total.eleMas),
    percent(dm.passive2.max_charged_cdRed_)
  )
)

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
          text: ct.chg('auto.skillParams.3'),
          value: dm.charged.spiritMoveStam,
          unit: '/s',
        },
        {
          text: ct.chg('auto.skillParams.4'),
          value: dm.charged.spiritJumpStam,
        },
        {
          text: ct.chg('auto.skillParams.5'),
          value: dm.charged.spiritDuration,
          unit: 's',
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: dm.charged.spiritCd,
          unit: 's',
        },
        {
          text: ct.chg('auto.skillParams.7'),
          value: dm.charged.spiritcallCost,
        },
        {
          node: infoMut(dmgFormulas.charged.dmg, {
            name: ct.chg('auto.skillParams.8'),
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
          node: infoMut(dmgFormulas.skill.pressDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.hold1Dmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.frostgroveDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.frostgroveDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.moonDuration,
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
      value: condSkillVerdantDew,
      path: condSkillVerdantDewPath,
      name: ct.ch('skillVerdantDewCond'),
      states: objKeyMap(skillVerdantDewArr, (vd) => ({
        name: `${vd}`,
        fields: [
          {
            node: infoMut(dmgFormulas.skill.hold2Dmg, {
              name: ct.chg('skill.skillParams.2'),
            }),
          },
        ],
      })),
    }),
    ct.condTem('skill', {
      value: condSkillAfterHit,
      path: condSkillAfterHitPath,
      name: st('hitOp.skill'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: skillAfterHit_dendro_res_,
            },
            {
              node: skillAfterHit_hydro_res_,
            },
            {
              text: stg('duration'),
              value: dm.skill.resDuration,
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
          text: ct.chg('burst.skillParams.0'),
          value: dm.burst.stacksGained,
        },
        {
          text: ct.chg('burst.skillParams.1'),
          value: dm.burst.moonToPale,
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
      value: condBurstPaleHymn,
      path: condBurstPaleHymnPath,
      teamBuff: true,
      name: ct.ch('burstPaleCond'),
      states: {
        on: {
          fields: [
            {
              node: burstPaleHymn_bloom_dmgInc,
            },
            {
              node: burstPaleHymn_hyperbloom_dmgInc,
            },
            {
              node: burstPaleHymn_burgeon_dmgInc,
            },
            {
              node: burstPaleHymn_lunarbloom_dmgInc,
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

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      path: condA1AfterSkillPath,
      value: condA1AfterSkill,
      name: st('afterUse.skill'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: a1AfterSkill_bloom_critRate_,
            },
            {
              node: a1AfterSkill_bloom_critDMG_,
            },
            {
              node: a1AfterSkill_bloom_critDMG_inactive,
            },
            {
              node: a1AfterSkill_hyperbloom_critRate_,
            },
            {
              node: a1AfterSkill_hyperbloom_critDMG_,
            },
            {
              node: a1AfterSkill_hyperbloom_critDMG_inactive,
            },
            {
              node: a1AfterSkill_burgeon_critRate_,
            },
            {
              node: a1AfterSkill_burgeon_critDMG_,
            },
            {
              node: a1AfterSkill_burgeon_critDMG_inactive,
            },
            {
              node: a1AfterSkill_lunarBloom_critRate_,
            },
            {
              node: a1AfterSkill_lunarBloom_critDMG_,
            },
            {
              text: stg('duration'),
              value: dm.passive1.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.headerTem('passive2', {
      fields: [
        {
          node: a4_skill_dmg_,
        },
        {
          node: infoMut(a4_charged_cdRed_, {
            name: ct.ch('charged_cdRed_'),
            unit: '%',
          }),
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3', [
    ct.headerTem('passive3', {
      teamBuff: true,
      fields: [
        {
          node: a0_lunarbloom_baseDmg_,
        },
      ],
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.heal, {
            name: stg('healing'),
          }),
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      value: condBurstPaleHymn,
      path: condBurstPaleHymnPath,
      teamBuff: true,
      name: ct.ch('burstPaleCond'),
      states: {
        on: {
          fields: [
            {
              node: c2PaleHymn_bloom_dmgInc,
            },
            {
              node: c2PaleHymn_hyperbloom_dmgInc,
            },
            {
              node: c2PaleHymn_burgeon_dmgInc,
            },
            {
              node: c2PaleHymn_lunarbloom_dmgInc,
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
    ct.headerTem('constellation2', {
      teamBuff: true,
      canShow: greaterEq(tally.moonsign, 2, 1),
      fields: [
        {
          node: c2Ascendant_lunarbloom_dmg_,
        },
      ],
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
    ct.fieldsTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.dmg1, {
            name: ct.ch('frostgroveAddlDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation6.dmg2, {
            name: ct.ch('normalAddlDmg'),
          }),
        },
      ],
    }),
    ct.headerTem('constellation6', {
      teamBuff: true,
      canShow: greaterEq(tally.moonsign, 2, 1),
      fields: [
        {
          node: c6Ascendant_lunarbloom_specialDmg_,
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
