import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1AfterSkillBurstGleam_eleMasDisp,
  a1AfterSkillBurst_geo_critDMG_disp,
  a1AfterSkillBurst_geo_critRate_disp,
  a4Song_geo_dmgIncDisp,
  a4Song_lunarcrystallize_directDmgIncDisp,
  burstC3,
  burstSong_geo_dmgIncDisp,
  burstSong_lunarcrystallize_directDmgIncDisp,
  c4BurstActive_defDisp,
  condA1AfterSkillBurst,
  condA1AfterSkillBurstPath,
  condBurstSong,
  condBurstSongPath,
  condC4BurstActive,
  condC4BurstActivePath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC5,
} = characterFormulas.Illuga

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i >= 3 ? i - 1 : i}`),
          textSuffix: i === 2 || i === 3 ? `(${i - 1})` : undefined,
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
          node: infoMut(dmgFormulas.skill.pressDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.holdDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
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
      path: condBurstSongPath,
      value: condBurstSong,
      teamBuff: true,
      name: ct.ch('burstCond'),
      states: {
        on: {
          fields: [
            {
              node: burstSong_geo_dmgIncDisp,
            },
            {
              node: burstSong_lunarcrystallize_directDmgIncDisp,
            },
          ],
        },
      },
    }),
    ct.headerTem('passive2', {
      teamBuff: true,
      fields: [
        {
          node: a4Song_geo_dmgIncDisp,
        },
        {
          node: a4Song_lunarcrystallize_directDmgIncDisp,
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      path: condA1AfterSkillBurstPath,
      value: condA1AfterSkillBurst,
      teamBuff: true,
      name: st('afterUse.skillOrBurst'),
      states: {
        on: {
          fields: [
            {
              node: a1AfterSkillBurst_geo_critRate_disp,
            },
            {
              node: a1AfterSkillBurst_geo_critDMG_disp,
            },
            {
              node: a1AfterSkillBurstGleam_eleMasDisp,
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
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.dmg, { name: st('dmg') }),
        },
      ],
    },
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      path: condC4BurstActivePath,
      value: condC4BurstActive,
      teamBuff: true,
      name: ct.ch('c4Cond'),
      states: {
        on: {
          fields: [
            {
              node: c4BurstActive_defDisp,
            },
          ],
        },
      },
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          text: ct.ch('c6Text'),
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
