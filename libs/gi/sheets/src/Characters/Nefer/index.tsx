import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { greaterEq, infoMut, input, tally } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0_lunarbloom_baseDmg_,
  a1MaxVeilEm_eleMas,
  a1VeilStacks_pp_mult_,
  burstC5,
  burstVeilsAbsorbed_burst_dmg_,
  c1_ppLunarbloom_addlMv,
  c4ShadowDance_dendro_enemyRes_,
  c6Gleam_lunarbloom_specialDmg_,
  condA1MaxVeilEm,
  condA1MaxVeilEmPath,
  condA1VeilStacks,
  condA1VeilStacksPath,
  condBurstVeilsAbsorbed,
  condBurstVeilsAbsorbedPath,
  condC4ShadowDance,
  condC4ShadowDancePath,
  data,
  dm,
  dmgFormulas,
  hasVeilSource,
  key,
  skillC3,
} = characterFormulas.Nefer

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
          multi: i === 2 ? 2 : undefined,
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
          value: dm.charged.chargingStam,
          unit: '/s',
        },
        {
          text: ct.chg('auto.skillParams.6'),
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
          node: infoMut(dmgFormulas.skill.nefer1Dmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.nefer2Dmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shade1Dmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shade2Dmg, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shade3Dmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.6'),
          value: dm.skill.usages,
        },
        {
          text: ct.chg('skill.skillParams.7'),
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
          node: infoMut(dmgFormulas.burst.hit1, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.hit2, {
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
    ct.condTem('burst', {
      canShow: greaterEq(input.asc, 1, hasVeilSource),
      path: condBurstVeilsAbsorbedPath,
      value: condBurstVeilsAbsorbed,
      name: ct.ch('burstVeilsAbsorbedCond'),
      states: (data) =>
        objKeyMap(
          range(1, data.get(input.constellation).value >= 2 ? 5 : 3),
          (stacks) => ({
            name: st('stack', { count: stacks }),
            fields: [
              {
                node: burstVeilsAbsorbed_burst_dmg_,
              },
            ],
          })
        ),
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      canShow: hasVeilSource,
      path: condA1VeilStacksPath,
      value: condA1VeilStacks,
      name: ct.ch('a1VeilStacksCond'),
      states: (data) =>
        objKeyMap(
          range(1, data.get(input.constellation).value >= 2 ? 5 : 3),
          (stacks) => ({
            name: st('stack', { count: stacks }),
            fields: [
              {
                node: infoMut(a1VeilStacks_pp_mult_, { name: ct.ch('a1Mult') }),
              },
              {
                text: stg('duration'),
                value: (data) =>
                  data.get(input.constellation).value >= 2
                    ? `${dm.passive1.veilDuration}s + ${dm.constellation2.durationInc}s = ${dm.passive1.veilDuration + dm.constellation2.durationInc}`
                    : dm.passive1.veilDuration,
                unit: 's',
              },
            ],
          })
        ),
    }),
    ct.condTem('passive1', {
      canShow: greaterEq(tally.moonsign, 2, 1),
      path: condA1MaxVeilEmPath,
      value: condA1MaxVeilEm,
      name: st('maxStacks'),
      states: {
        on: {
          fields: [
            {
              node: a1MaxVeilEm_eleMas,
            },
            {
              text: stg('duration'),
              value: dm.passive1.eleMasDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  passive2: ct.talentTem('passive2'),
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
          node: infoMut(c1_ppLunarbloom_addlMv, { name: ct.ch('c1AddlMv') }),
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          text: ct.ch('c2Text'),
        },
      ],
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      path: condC4ShadowDancePath,
      value: condC4ShadowDance,
      teamBuff: true,
      name: ct.ch('c4ShadowDanceCond'),
      states: {
        on: {
          fields: [
            {
              node: c4ShadowDance_dendro_enemyRes_,
            },
            {
              text: stg('duration'),
              value: dm.constellation4.duration,
              unit: 's',
              fixed: 1,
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
          text: ct.ch('c6Text'),
        },
        {
          node: infoMut(dmgFormulas.constellation6.dmg, { name: st('dmg') }),
        },
        {
          node: c6Gleam_lunarbloom_specialDmg_,
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
