import { ColorText } from '@genshin-optimizer/common/ui'
import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, greaterEq, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0_stellarswirl_baseDmg_,
  a1StacksArr,
  a1Stacks_spiritMult_,
  a4Radiance_atk_,
  a4Radiance_eleMas,
  burstC5,
  c1Armed_stellarswirl_dmg_,
  c2Stacks_atk_,
  c6_stellarswirl_specialDmg_,
  condA0StellarRadiance,
  condA0StellarRadiancePath,
  condA1Stacks,
  condA1StacksPath,
  condSkillArmed,
  condSkillArmedPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
} = characterFormulas.Vesna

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
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.7'),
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
          node: infoMut(dmgFormulas.skill.sword1Dmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.sword2Dmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.sword2SpiritDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.sword3SpiritDmg, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.sword3SpiritFinalDmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.sword2SpiritStellarswirlDmg, {
            name: ct.chg('skill.skillParams.6'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.sword3SpiritStellarswirlDmg, {
            name: ct.chg('skill.skillParams.7'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.sword3SpiritFinalStellarswirlDmg, {
            name: ct.chg('skill.skillParams.8'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.windPinionDmg, {
            name: ct.chg('skill.skillParams.9'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      path: condSkillArmedPath,
      value: condSkillArmed,
      name: ct.ch('skillArmedCond'),
      states: {
        on: {
          fields: [
            {
              text: <ColorText color="anemo">{st('infusion.anemo')}</ColorText>,
            },
            {
              text: ct.chg('skill.skillParams.10'),
              value: dm.skill.duration,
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
          node: infoMut(dmgFormulas.burst.spiritDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.spiritStellarswirlDmg, {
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
          value: dm.burst.enerCost,
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      path: condA1StacksPath,
      value: condA1Stacks,
      name: ct.ch('a1StacksCond'),
      states: objKeyMap(a1StacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: infoMut(a1Stacks_spiritMult_, { name: ct.ch('spiritMult_') }),
          },
        ],
      })),
    }),
    ct.headerTem('constellation2', {
      canShow: greaterEq(c2Stacks_atk_, 0.01, 1),
      fields: [
        {
          node: c2Stacks_atk_,
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      canShow: equal(condA0StellarRadiance, 'ss', 1),
      fields: [
        {
          node: a4Radiance_atk_,
        },
        {
          node: a4Radiance_eleMas,
        },
      ],
    }),
  ]),
  passive3: ct.talentTem('passive3', [
    ct.headerTem('passive3', {
      teamBuff: true,
      fields: [
        {
          node: a0_stellarswirl_baseDmg_,
        },
      ],
    }),
    ct.condTem('passive3', {
      path: condA0StellarRadiancePath,
      value: condA0StellarRadiance,
      name: st('elementalReaction.team.stellarswirl'),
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
    ct.condTem('constellation1', {
      path: condSkillArmedPath,
      value: condSkillArmed,
      name: ct.ch('skillArmedCond'),
      states: {
        on: {
          fields: [
            {
              node: c1Armed_stellarswirl_dmg_,
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          text: st('talentEnhance.passive1'),
        },
      ],
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.headerTem('constellation4', {
      fields: [
        {
          text: st('talentEnhance.passive2'),
        },
      ],
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.transposeDmg, {
            name: ct.ch('transposeDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation6.swordDmg, {
            name: ct.ch('transposeSwordDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation6.swordStellarswirlDmg, {
            name: ct.ch('transposeSwordStellarswirlDmg'),
          }),
        },
      ],
    },
    {
      fields: [
        {
          node: c6_stellarswirl_specialDmg_,
        },
      ],
    },
  ]),
}
export default new CharacterSheet(sheet, data)
