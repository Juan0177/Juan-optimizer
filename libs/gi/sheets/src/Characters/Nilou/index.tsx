import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, input, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a1AfterSkillAndHit_eleMas,
  bountifulBloom_dmg_,
  burstC3,
  c2_dendro_enemyRes_,
  c2_hydro_enemyRes_,
  c4_burst_dmg_,
  c6_critDMG_,
  c6_critRate_,
  condA1AfterHit,
  condA1AfterHitPath,
  condA1AfterSkill,
  condA1AfterSkillPath,
  condC2Dendro,
  condC2DendroPath,
  condC2Hydro,
  condC2HydroPath,
  condC4AfterPirHit,
  condC4AfterPirHitPath,
  data,
  dm,
  dmgFormulas,
  isGoldenChaliceBountyActive,
  key,
  onlyDendroHydroTeam,
  skillC5,
} = characterFormulas.Nilou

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
          node: infoMut(dmgFormulas.charged.dmg1, {
            name: ct.chg('auto.skillParams.3'),
          }),
          textSuffix: '(1)',
        },
        {
          node: infoMut(dmgFormulas.charged.dmg2, {
            name: ct.chg('auto.skillParams.3'),
          }),
          textSuffix: '(2)',
        },
        {
          text: ct.chg('auto.skillParams.4'),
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
          node: infoMut(dmgFormulas.skill.skillDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dance1Dmg, {
            name: ct.ch('skill.dance1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.whirl1Dmg, {
            name: ct.ch('skill.whirl1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dance2Dmg, {
            name: ct.ch('skill.dance2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.whirl2Dmg, {
            name: ct.ch('skill.whirl2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.moonDmg, {
            name: ct.ch('skill.illusion'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.wheelDmg, {
            name: ct.ch('skill.wheel'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.pirouetteDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.5'),
          value: dm.skill.lunarPrayerDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.6'),
          value: (data) =>
            data.get(input.constellation).value >= 1
              ? `${dm.skill.tranquilityAuraDuration}s + ${
                  dm.constellation1.durationInc
                }s = ${
                  dm.skill.tranquilityAuraDuration +
                  dm.constellation1.durationInc
                }`
              : dm.skill.tranquilityAuraDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('constellation4', {
      path: condC4AfterPirHitPath,
      value: condC4AfterPirHit,
      name: ct.ch('c4.condName'),
      states: {
        on: {
          fields: [
            {
              text: stg('energyRegen'),
              value: dm.constellation4.energyRegen,
            },
            {
              node: c4_burst_dmg_,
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

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.skillDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.aeonDmg, {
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
          value: dm.burst.cost,
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      teamBuff: true,
      canShow: unequal(onlyDendroHydroTeam, 1, 1),
      fields: [
        {
          text: ct.ch('passive1.notDendroHydroTeam'),
        },
      ],
    }),
    ct.condTem('passive1', {
      path: condA1AfterSkillPath,
      value: condA1AfterSkill,
      teamBuff: true,
      canShow: onlyDendroHydroTeam,
      name: ct.ch('passive1.underChaliceEffect'),
      states: {
        on: {
          fields: [
            {
              text: ct.ch('passive1.bountifulCores'),
            },
          ],
        },
      },
    }),
    ct.condTem('passive1', {
      path: condA1AfterHitPath,
      value: condA1AfterHit,
      name: ct.ch('passive1.condName'),
      teamBuff: true,
      canShow: isGoldenChaliceBountyActive,
      states: {
        on: {
          fields: [
            {
              node: a1AfterSkillAndHit_eleMas,
            },
            {
              text: stg('duration'),
              value: dm.passive1.buffDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('passive2', {
      canShow: isGoldenChaliceBountyActive,
      teamBuff: true,
      fields: [
        {
          node: bountifulBloom_dmg_,
        },
      ],
    }),
    ct.condTem('constellation2', {
      teamBuff: true,
      canShow: isGoldenChaliceBountyActive,
      states: {
        hydro: {
          path: condC2HydroPath,
          value: condC2Hydro,
          name: st('hitOp.hydro'),
          fields: [
            {
              node: c2_hydro_enemyRes_,
            },
            {
              text: st('effectDuration.hydro'),
              value: dm.constellation2.duration,
              unit: 's',
            },
          ],
        },
        dendro: {
          path: condC2DendroPath,
          value: condC2Dendro,
          name: st('hitOp.dendro'),
          fields: [
            {
              node: c2_dendro_enemyRes_,
            },
            {
              text: st('effectDuration.dendro'),
              value: dm.constellation2.duration,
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
  constellation2: ct.talentTem('constellation2'),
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
