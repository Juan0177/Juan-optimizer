import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0_stellarconduct_baseDmg_,
  a0_stellarswirl_baseDmg_,
  a1Decoding_prism_mult_,
  a1Decoding_ray_mult_,
  a1TacticsArr,
  a4EleMas,
  autoC3,
  burstC5,
  c1Decoding_stellar_dmg_obj,
  c2StacksArr,
  c2Stacks_beam_critDMG1_,
  c2Stacks_beam_critDMG2_,
  c6_stellar_specialDmg_obj,
  condA0StellarRadiance,
  condA0StellarRadiancePath,
  condA1Decoding,
  condA1DecodingPath,
  condA1Tactics,
  condA1TacticsPath,
  condC1Decoding,
  condC1DecodingPath,
  condC2Stacks,
  condC2StacksPath,
  data,
  dm,
  dmgFormulas,
  key,
} = characterFormulas.Sandrone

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
          node: infoMut(dmgFormulas.charged.sweepDmg, {
            name: ct.chg('auto.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.beamDmg, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.beamStellarDmg, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.beamSsDmg, {
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.overdriveDmg, {
            name: ct.chg('auto.skillParams.7'),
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
          node: infoMut(dmgFormulas.skill.prismDmg1, {
            name: ct.chg('skill.skillParams.0'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.prismDmg2, {
            name: ct.chg('skill.skillParams.0'),
            textSuffix: '(2)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.prismStellarDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.prismSsDmg, {
            name: ct.chg('skill.skillParams.2'),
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
          node: infoMut(dmgFormulas.burst.bombardDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.rayDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.rayStellarDmg, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.raySsDmg, {
            name: ct.chg('burst.skillParams.3'),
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
      path: condA1DecodingPath,
      value: condA1Decoding,
      canShow: unequal(condA0StellarRadiance, undefined, 1),
      name: ct.ch('a1DecodingCond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(a1Decoding_prism_mult_, {
                name: ct.ch('prismMult_'),
              }),
            },
          ],
        },
      },
    }),
    ct.condTem('passive1', {
      path: condA1TacticsPath,
      value: condA1Tactics,
      canShow: unequal(condA0StellarRadiance, undefined, 1),
      name: ct.ch('a1TacticsCond'),
      states: objKeyMap(a1TacticsArr, (stack) => ({
        name: `${stack}`,
        fields: [
          {
            node: infoMut(a1Decoding_ray_mult_, {
              name: ct.ch('rayMult_'),
              pivot: true,
              unit: '%',
            }),
          },
        ],
      })),
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: a4EleMas,
        },
      ],
    }),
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
      name: st('elementalReaction.stellar.radiance'),
      states: {
        on: {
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
    ct.condTem('constellation1', {
      path: condC1DecodingPath,
      value: condC1Decoding,
      name: ct.ch('c1Cond'),
      teamBuff: true,
      states: {
        on: {
          fields: Object.values(c1Decoding_stellar_dmg_obj).map((node) => ({
            node,
          })),
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          node: infoMut(c2Stacks_beam_critDMG1_, {
            name: ct.ch('beam_critDMG_'),
          }),
        },
      ],
    }),
    ct.condTem('constellation2', {
      path: condC2StacksPath,
      value: condC2Stacks,
      name: ct.ch('c2Cond'),
      canShow: unequal(condA0StellarRadiance, undefined, 1),
      states: objKeyMap(c2StacksArr, (stack) => ({
        name: `${stack}`,
        fields: [
          {
            node: infoMut(c2Stacks_beam_critDMG2_, {
              name: ct.ch('beam_critDMG_'),
            }),
          },
        ],
      })),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: autoC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.fieldsTem('constellation4', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.dmg, {
            name: ct.ch('c4StellarDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation4.ssDmg, {
            name: ct.ch('c4StellarSwirlDmg'),
          }),
        },
        {
          text: stg('cd'),
          value: dm.constellation4.cd,
          unit: 's',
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
          node: infoMut(dmgFormulas.constellation6.dmg, {
            name: ct.ch('c6Dmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation6.dmg2, {
            name: ct.ch('c6StellarDmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation6.ssDmg, {
            name: ct.ch('c6StellarSwirlDmg'),
          }),
        },
      ],
    }),
    ct.headerTem('constellation6', {
      fields: Object.values(c6_stellar_specialDmg_obj).map((node) => ({
        node,
      })),
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
