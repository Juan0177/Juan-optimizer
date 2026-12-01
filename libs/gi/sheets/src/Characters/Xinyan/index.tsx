import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  burstC5,
  c1Crit_atkSPD_,
  c2BurstPhysical_critRate_,
  c4SkillHit_physical_enemyRes_,
  c6_chargedAtkBonus,
  c6_staminaChargedDec_,
  condC1Crit,
  condC1CritPath,
  condC4SkillHit,
  condC4SkillHitPath,
  condC6Charged,
  condC6ChargedPath,
  condP2Shield,
  condP2ShieldPath,
  data,
  dm,
  dmgFormulas,
  key,
  p2Shield_physical_dmg_Disp,
  skillC3,
} = characterFormulas.Xinyan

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
          node: infoMut(dmgFormulas.charged.spin, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.final, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: `${dm.charged.stamina}/s`,
        },
      ],
    },
    ct.headerTem('constellation6', {
      fields: [
        {
          node: c6_staminaChargedDec_,
        },
      ],
    }),
    ct.condTem('constellation6', {
      value: condC6Charged,
      path: condC6ChargedPath,
      name: ct.ch('c6.duringCharge'),
      states: {
        on: {
          fields: [
            {
              node: c6_chargedAtkBonus,
            },
          ],
        },
      },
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
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(
            dmgFormulas.skill['normShield1' as keyof typeof dmgFormulas.skill],
            {
              name: ct.chg('skill.skillParams.1'),
            }
          ),
        },
        {
          node: infoMut(
            dmgFormulas.skill['pyroShield1' as keyof typeof dmgFormulas.skill],
            {
              name: ct.ch('skill.pyroShield.1'),
            }
          ),
        },
        {
          node: infoMut(
            dmgFormulas.skill['normShield2' as keyof typeof dmgFormulas.skill],
            {
              name: ct.chg('skill.skillParams.2'),
            }
          ),
        },
        {
          node: infoMut(
            dmgFormulas.skill['pyroShield2' as keyof typeof dmgFormulas.skill],
            {
              name: ct.ch('skill.pyroShield.2'),
            }
          ),
        },
        {
          node: infoMut(
            dmgFormulas.skill['normShield3' as keyof typeof dmgFormulas.skill],
            {
              name: ct.chg('skill.skillParams.3'),
            }
          ),
        },
        {
          node: infoMut(
            dmgFormulas.skill['pyroShield3' as keyof typeof dmgFormulas.skill],
            {
              name: ct.ch('skill.pyroShield.3'),
            }
          ),
        },
        {
          node: infoMut(dmgFormulas.skill.lvl3Dmg, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.5'),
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

    ct.headerTem('passive1', {
      fields: [
        {
          text: ct.ch('p1.desc'),
        },
      ],
    }),
    ct.condTem('passive2', {
      value: condP2Shield,
      path: condP2ShieldPath,
      name: ct.ch('p2.activeShield'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: p2Shield_physical_dmg_Disp,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation4', {
      value: condC4SkillHit,
      path: condC4SkillHitPath,
      name: ct.ch('c4.swingHit'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: c4SkillHit_physical_enemyRes_,
            },
            {
              text: stg('duration'),
              value: dm.c4.duration,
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
          node: infoMut(dmgFormulas.burst.pressPhysDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.dotPyroDmg, {
            name: ct.chg('burst.skillParams.1'),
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
    ct.headerTem('constellation2', {
      fields: [
        {
          node: infoMut(c2BurstPhysical_critRate_, { name: ct.ch('c2.key_') }),
        },
        {
          text: ct.ch('c2.shield'),
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      value: condC1Crit,
      path: condC1CritPath,
      name: st('hitOp.crit'),
      states: {
        on: {
          fields: [
            {
              node: c1Crit_atkSPD_,
            },
            {
              text: stg('duration'),
              value: dm.c1.duration,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: dm.c1.cd,
              unit: 's',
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
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
