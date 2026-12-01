import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1Vortex_anemo_enemyRes_,
  a4Chorus_cryo_dmgIncDisp,
  a4Chorus_hydro_dmgIncDisp,
  a4Chorus_stellarswirl_dmgIncDisp,
  a4LeadVocal_cryo_dmgIncDisp,
  a4LeadVocal_hydro_dmgIncDisp,
  a4LeadVocal_stellarswirl_dmgIncDisp,
  burstC5,
  c1Heal_atk,
  c2State_cryo_critDMG_disp,
  c2State_hydro_critDMG_disp,
  c2State_stellarswirl_critDMG_disp,
  c4State_heal_,
  c4State_hp_,
  c6Song_cryo_dmg_,
  c6Song_hydro_dmg_,
  c6Song_stellarswirl_specialDMG_,
  condA1Vortex,
  condA1VortexPath,
  condA4Chorus,
  condA4ChorusPath,
  condA4LeadVocal,
  condA4LeadVocalPath,
  condC1Heal,
  condC1HealPath,
  condC2State,
  condC2StatePath,
  condC4State,
  condC4StatePath,
  condSkillHit,
  condSkillHitPath,
  condSkillSong,
  condSkillSongPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
  skillHit_cryo_enemyRes_,
  skillHit_hydro_enemyRes_,
  skillSong_burst_mult_,
} = characterFormulas.Vodyanitsa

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
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.5'),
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
          text: stg('duration'),
          value: (data) =>
            data.get(input.constellation).value >= 2
              ? `${dm.skill.duration}s + ${dm.constellation2.durationInc}s = ${dm.skill.duration + dm.constellation2.durationInc}`
              : dm.skill.duration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.hornDmgInterval,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.hornDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.songHeal, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.songHealInterval,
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
    ct.condTem('skill', {
      path: condSkillHitPath,
      value: condSkillHit,
      teamBuff: true,
      name: st('hitOp.skill'),
      states: {
        on: {
          fields: [
            {
              node: skillHit_hydro_enemyRes_,
            },
            {
              node: skillHit_cryo_enemyRes_,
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
    ct.headerTem('constellation2', {
      fields: [
        {
          text: st('durationInc'),
          value: dm.constellation2.durationInc,
          unit: 's',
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
    ct.condTem('skill', {
      path: condSkillSongPath,
      value: condSkillSong,
      teamBuff: true,
      name: ct.ch('skillSongCond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(skillSong_burst_mult_, {
                name: st('dmgMult.burst'),
              }),
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      path: condA1VortexPath,
      value: condA1Vortex,
      teamBuff: true,
      name: ct.ch('a1Cond'),
      states: {
        on: {
          fields: [
            {
              node: a1Vortex_anemo_enemyRes_,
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
    ct.condTem('passive2', {
      path: condA4LeadVocalPath,
      value: condA4LeadVocal,
      teamBuff: true,
      name: ct.ch('a4LeadVocalCond'),
      states: {
        on: {
          fields: [
            {
              node: a4LeadVocal_hydro_dmgIncDisp,
            },
            {
              node: a4LeadVocal_cryo_dmgIncDisp,
            },
            {
              node: a4LeadVocal_stellarswirl_dmgIncDisp,
            },
            {
              text: st('triggerQuota'),
              value: dm.passive2.leadStackGain,
            },
            {
              text: stg('duration'),
              value: 30,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('passive2', {
      path: condA4ChorusPath,
      value: condA4Chorus,
      teamBuff: true,
      name: ct.ch('a4ChorusCond'),
      states: {
        on: {
          fields: [
            {
              node: a4Chorus_hydro_dmgIncDisp,
            },
            {
              node: a4Chorus_cryo_dmgIncDisp,
            },
            {
              node: a4Chorus_stellarswirl_dmgIncDisp,
            },
            {
              text: st('triggerQuota'),
              value: dm.passive2.chorusStackGain,
            },
            {
              text: stg('duration'),
              value: 30,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      path: condC1HealPath,
      value: condC1Heal,
      teamBuff: true,
      name: ct.ch('c1Cond'),
      states: {
        on: {
          fields: [
            {
              node: c1Heal_atk,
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
      path: condC2StatePath,
      value: condC2State,
      teamBuff: true,
      name: ct.ch('c2Cond'),
      states: {
        voice: {
          name: ct.ch('c2VoiceCond'),
          fields: [
            {
              node: c2State_hydro_critDMG_disp,
            },
            {
              node: c2State_cryo_critDMG_disp,
            },
            {
              text: stg('duration'),
              value: dm.constellation2.duration,
              unit: 's',
            },
          ],
        },
        vortex: {
          name: ct.ch('c2VortexCond'),
          fields: [
            {
              node: c2State_stellarswirl_critDMG_disp,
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
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      path: condC4StatePath,
      value: condC4State,
      teamBuff: true,
      name: ct.ch('c1Cond'),
      states: {
        below: {
          name: st('lessPercentHP', {
            percent: dm.constellation4.hpThresh * 100,
          }),
          fields: [
            {
              node: infoMut(c4State_heal_, { name: ct.ch('c4HealMult_') }),
            },
          ],
        },
        above1: {
          name: ct.ch('c4AboveCond', {
            count: 1,
          }),
          fields: [
            {
              node: c4State_hp_,
            },
            {
              text: stg('duration'),
              value: dm.constellation4.duration,
              unit: 's',
            },
          ],
        },
        above2: {
          name: ct.ch('c4AboveCond', {
            count: 2,
          }),
          fields: [
            {
              node: c4State_hp_,
            },
            {
              text: stg('duration'),
              value: dm.constellation4.duration,
              unit: 's',
            },
          ],
        },
        above3: {
          name: ct.ch('c4AboveCond', {
            count: 3,
          }),
          fields: [
            {
              node: c4State_hp_,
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
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          text: st('talentEnhance.constellation.2'),
        },
      ],
    }),
    ct.condTem('constellation6', {
      path: condSkillSongPath,
      value: condSkillSong,
      teamBuff: true,
      name: ct.ch('skillSongCond'),
      states: {
        on: {
          fields: [
            {
              node: c6Song_hydro_dmg_,
            },
            {
              node: c6Song_cryo_dmg_,
            },
            {
              node: c6Song_stellarswirl_specialDMG_,
            },
          ],
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
