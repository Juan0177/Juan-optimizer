import { objKeyMap, objKeyValMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { allStellarReactionKeys } from '@genshin-optimizer/gi/consts'
import { infoMut, input, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0_stellarconduct_baseDmg_,
  a0_stellarswirl_baseDmg_,
  a1SelfSplendor_stellar_dmg_obj,
  a1TeamSplendorMaxArr,
  a1TeamSplendor_stellar_dmg_disp,
  a4_stellar_mult_disp,
  burstC5,
  burst_stellar_dmg_obj,
  c2NearOpponent_anemo_enemyRes_,
  c2NearOpponent_cryo_enemyRes_,
  c2NearOpponent_electro_enemyRes_,
  c2SelfSplendor_atk_,
  c2TeamSplendor_atk_disp,
  c4Burst_stellar_dmg_disp,
  c6Self_stellar_specialDmg_obj,
  c6Team_stellar_specialDmg_obj,
  condA0StellarRadiance,
  condA0StellarRadiancePath,
  condA1TeamSplendor,
  condA1TeamSplendorPath,
  condBurst,
  condBurstPath,
  condC2NearOpponent,
  condC2NearOpponentPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
} = characterFormulas.Odette

const ct = charTemplates(key)
const a1TeamSplendorArr = range(0, dm.passive1.stackGain)
const a1TeamSplendor_stellar_dmg_dispObj = objKeyValMap(
  allStellarReactionKeys,
  (k) => [
    `${k}_dmg_`,
    infoMut(
      { ...a1TeamSplendor_stellar_dmg_disp },
      { path: `${k}_dmg_`, isTeamBuff: true }
    ),
  ]
)
const c4Burst_stellar_dmg_dispObj = objKeyValMap(
  allStellarReactionKeys,
  (k) => [
    `${k}_dmg_`,
    infoMut({ ...c4Burst_stellar_dmg_disp }, { path: `${k}_dmg_` }),
  ]
)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i > 2 ? i - 1 : i}`),
          textSuffix: i >= 2 && i <= 3 ? `(${i - 1})` : undefined,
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
            name: ct.chg('auto.skillParams.5'),
          }),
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
          node: infoMut(dmgFormulas.skill.codaDotDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.codaStellarconductDmg, {
            name: ct.ch('codaStellarconductDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.codaStellarswirlDmg, {
            name: ct.ch('codaStellarswirlDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.plumeDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.plumeStellarconductDmg, {
            name: ct.ch('plumeStellarconductDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.plumeStellarswirlDmg, {
            name: ct.ch('plumeStellarswirlDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.wingDmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.wingStellarconductDmg, {
            name: ct.ch('wingStellarconductDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.wingStellarswirlDmg, {
            name: ct.ch('wingStellarswirlDmg'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.7'),
          value: dm.skill.codaCd,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.8'),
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
          node: infoMut(dmgFormulas.burst.slashDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.finalDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: dm.burst.soloDuration,
          unit: 's',
        },
        {
          text: stg('energyCost'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('burst', {
      path: condBurstPath,
      value: condBurst,
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            ...Object.values(burst_stellar_dmg_obj).map((node) => ({ node })),
            {
              text: stg('duration'),
              value: dm.burst.snowDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation4', {
      teamBuff: true,
      fields: Object.values(c4Burst_stellar_dmg_dispObj).map((node) => ({
        node,
      })),
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      path: condA1TeamSplendorPath,
      value: condA1TeamSplendor,
      teamBuff: true,
      name: ct.ch('a1Cond'),
      states: (data) =>
        objKeyMap(
          data.get(input.constellation).value < 1
            ? a1TeamSplendorArr
            : a1TeamSplendorMaxArr,
          (stack) => ({
            name: st('stack', { count: stack }),
            fields: [
              ...Object.values(a1SelfSplendor_stellar_dmg_obj).map((node) => ({
                node,
              })),
              ...Object.values(a1TeamSplendor_stellar_dmg_dispObj).map(
                (node) => ({ node })
              ),
            ],
          })
        ),
    }),
    ct.headerTem('constellation2', {
      canShow: unequal(condA1TeamSplendor, undefined, 1),
      teamBuff: true,
      fields: [
        {
          node: c2SelfSplendor_atk_,
        },
        {
          node: c2TeamSplendor_atk_disp,
        },
      ],
    }),
    ct.headerTem('constellation6', {
      canShow: unequal(condA1TeamSplendor, undefined, 1),
      teamBuff: true,
      fields: Object.values(c6Team_stellar_specialDmg_obj).map((node) => ({
        node,
      })),
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    {
      fields: [
        {
          node: infoMut(a4_stellar_mult_disp, { name: ct.ch('glimmerMult_') }),
        },
      ],
    },
  ]),
  passive3: ct.talentTem('passive3', [
    ct.headerTem('passive3', {
      teamBuff: true,
      fields: [
        {
          node: a0_stellarconduct_baseDmg_,
        },
        {
          node: a0_stellarswirl_baseDmg_,
        },
      ],
    }),
    ct.condTem('passive3', {
      path: condA0StellarRadiancePath,
      value: condA0StellarRadiance,
      teamBuff: true,
      name: st('elementalReaction.stellar.radiance'),
      states: {
        sc: {
          name: st('elementalReaction.polestar.inside'),
          fields: [
            {
              text: st('elementalReaction.stellar.gainRadianceSc'),
            },
          ],
        },
        ss: {
          name: st('elementalReaction.team.stellarswirl'),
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
          node: infoMut(dmgFormulas.constellation1.stellarconduct_dmg, {
            name: st('otherDmg.stellarconduct'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation1.stellarswirl_dmg, {
            name: st('otherDmg.stellarswirl'),
          }),
        },
        {
          text: st('talentEnhance.passive1'),
        },
      ],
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
    ct.condTem('constellation2', {
      path: condC2NearOpponentPath,
      value: condC2NearOpponent,
      name: ct.ch('c2Cond'),
      teamBuff: true,
      canShow: unequal(condA0StellarRadiance, undefined, 1),
      states: {
        on: {
          fields: [
            {
              node: c2NearOpponent_cryo_enemyRes_,
            },
            {
              node: c2NearOpponent_anemo_enemyRes_,
            },
            {
              node: c2NearOpponent_electro_enemyRes_,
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
    ct.fieldsTem('constellation4', {
      fields: [
        {
          text: st('talentEnhance.burst'),
        },
        {
          node: infoMut(dmgFormulas.constellation4.stellarconduct_dmg, {
            name: st('otherDmg.stellarconduct'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation4.stellarswirl_dmg, {
            name: st('otherDmg.stellarswirl'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.constellation4.cd,
          unit: 's',
          fixed: 1,
        },
      ],
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          text: st('talentEnhance.passive1'),
        },
        ...Object.values(c6Self_stellar_specialDmg_obj).map((node) => ({
          node,
        })),
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
