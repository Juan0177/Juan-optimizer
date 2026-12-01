import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  autoC3,
  c2_eleMas,
  c4MaxMomentum,
  c6_electro_critRate_,
  c6_stellarconduct_critDMG_,
  condC2Excess,
  condC2ExcessPath,
  condC2Skill,
  condC2SkillPath,
  condC6Hit,
  condC6HitPath,
  condDirective,
  condDirectivePath,
  condMomentum,
  condMomentumPath,
  condRadiance,
  condRadiancePath,
  data,
  directive_electro_dmgIncDisp,
  directive_stellarconduct_dmgIncDisp,
  dm,
  dmgFormulas,
  key,
  maxMomentum,
  radianceOn,
  skillC5,
} = characterFormulas.Valeriy

const ct = charTemplates(key)
// the special Charged Attack needs at least 40
const momentumArr = range(4, 13).map((n) => n * 10)

// only the variant that applies (outside / inside Radiance: Stellar-Conduct)
const inRadiance = (data: UIData) => data.get(radianceOn).value === 1
const directiveFields = [
  {
    node: directive_electro_dmgIncDisp,
    canShow: (data: UIData) => !inRadiance(data),
  },
  {
    node: directive_stellarconduct_dmgIncDisp,
    canShow: (data: UIData) => inRadiance(data),
  },
]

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
          node: infoMut(dmgFormulas.charged.mortarDmg, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.5'),
          value: dm.charged.stam,
        },
        {
          text: ct.chg('auto.skillParams.8'),
          value: dm.directive.stacks,
        },
        {
          text: ct.chg('auto.skillParams.9'),
          value: dm.directive.duration,
          unit: 's',
        },
      ],
    },
    ct.condTem('auto', {
      path: condDirectivePath,
      value: condDirective,
      name: ct.ch('directiveCond'),
      teamBuff: true,
      states: {
        on: {
          fields: directiveFields,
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
          node: infoMut(dmgFormulas.skill.shield, {
            name: st('dmgAbsorption.none'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.electroShield, {
            name: st('dmgAbsorption.electro'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.shieldDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('constellation2', {
      path: condC2SkillPath,
      value: condC2Skill,
      name: st('afterUse.skill'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            { node: c2_eleMas },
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

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.dmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.shellDmg, {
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
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condMomentumPath,
      value: condMomentum,
      name: ct.ch('momentumCond'),
      teamBuff: true,
      states: (data) =>
        objKeyMap(
          momentumArr.filter(
            (n) =>
              n <=
              maxMomentum +
                (data.get(input.constellation).value >= 4 ? c4MaxMomentum : 0)
          ),
          (n) => ({
            name: `${n}`,
            fields: directiveFields,
          })
        ),
    }),
  ]),
  passive3: ct.talentTem('passive3', [
    ct.condTem('passive3', {
      path: condRadiancePath,
      value: condRadiance,
      name: st('elementalReaction.polestar.inside'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              text: st('elementalReaction.stellar.gainRadianceSc'),
            },
          ],
        },
      },
    }),
  ]),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2ExcessPath,
      value: condC2Excess,
      name: ct.ch('c2ExcessCond'),
      states: {
        on: {
          fields: [{ node: dmgFormulas.skill.shield }],
        },
      },
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: autoC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      path: condC6HitPath,
      value: condC6Hit,
      name: ct.ch('c6Cond'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            { node: c6_electro_critRate_ },
            { node: c6_stellarconduct_critDMG_ },
            {
              text: stg('duration'),
              value: dm.constellation6.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
