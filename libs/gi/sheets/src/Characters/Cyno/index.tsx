import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  constant,
  equal,
  infoMut,
  type NumNode,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a1Judication_soulfarer_dmg_,
  afterBurst_eleMas,
  burstC3,
  c1Together_eleMasValue,
  c2NormHitStacksArr,
  c2TeamHitStacksArr,
  c2TeamHit_stellarconduct_dmg_value,
  c2_electro_dmg_,
  condA1Judication,
  condA1JudicationPath,
  condAfterBurst,
  condAfterBurstPath,
  condC1Together,
  condC1TogetherPath,
  condC2NormHitStacks,
  condC2NormHitStacksPath,
  condC2TeamHit,
  condC2TeamHitPath,
  condLockRevelation,
  condLockRevelationPath,
  condLockStellarRadianceSc,
  condLockStellarRadianceScPath,
  data,
  dm,
  dmgFormulas,
  elementKey,
  key,
  skillC5,
} = characterFormulas.Cyno

const lockRevelation = equal(condLockRevelation, 'on', 1)

const ct = charTemplates(key, lockRevelation)
/**
 * Together We Rise's holder: the member a rotation names (`c1Together` is its key: Cyno, then the
 * first member switched in after him, who keeps it), or set on by hand ('on'), the active one
 */
const hasTogether = (node: NumNode) =>
  unequal(condC1Together, undefined, unequal(condC1Together, '', node))
const c1Together_eleMasDisp = hasTogether(c1Together_eleMasValue)
const c2TeamHit_stellarconduct_dmg_disp = infoMut(
  hasTogether(c2TeamHit_stellarconduct_dmg_value),
  { path: 'stellarconduct_dmg_', isTeamBuff: true }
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
          node: infoMut(dmgFormulas.skill.riteDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.durationBonus,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
          fixed: 1,
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.cdRite,
          unit: 's',
        },
      ],
    },
    ct.headerTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.boltDmg, {
            name: ct.ch('p1Dmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.passive1.boltStellarDmg, {
            name: ct.ch('p1StellarDmg'),
          }),
        },
      ],
    }),
    ct.condTem('passive1', {
      path: condA1JudicationPath,
      value: condA1Judication,
      name: ct.ch('judication'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(a1Judication_soulfarer_dmg_, {
                name: ct.ch('a1soulfarer_dmg_'),
              }),
            },
          ],
        },
      },
    }),
    ct.headerTem('passive2', {
      canShow: unequal(dmgFormulas.passive2.boltDmgInc, 0, 1),
      fields: [
        {
          node: infoMut(dmgFormulas.passive2.boltDmgInc, {
            name: ct.ch('boltDmgInc'),
          }),
        },
        {
          node: infoMut(dmgFormulas.passive2.a4_boltStellar_dmgInc, {
            name: ct.ch('boltStellarDmgInc'),
          }),
        },
      ],
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        ...dm.burst.normal.hitArr.map((_, i) => ({
          node: infoMut(
            dmgFormulas.burst[`normal_${i}` as keyof typeof dmgFormulas.burst],
            {
              name: ct.chg(`burst.skillParams.${i}`),
              multi: i === 3 ? 2 : undefined,
            }
          ),
        })),
        {
          node: infoMut(dmgFormulas.burst.charged, {
            name: ct.chg('burst.skillParams.5'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.6'),
          value: dm.burst.charged.stamina,
        },
        ...Object.entries(dm.burst.plunging).map(([key]) => ({
          node: infoMut(
            dmgFormulas.burst[
              `plunging_${key}` as keyof typeof dmgFormulas.burst
            ],
            {
              name: stg(`plunging.${key}`),
            }
          ),
        })),
        {
          text: ct.chg('burst.skillParams.10'),
          value: dm.burst.duration,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.11'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.12'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('burst', {
      path: condAfterBurstPath,
      value: condAfterBurst,
      name: ct.ch('duringBurst'),
      states: {
        on: {
          fields: [
            {
              node: afterBurst_eleMas,
            },
            {
              text: st(`infusion.${elementKey}`),
              variant: elementKey,
            },
            {
              text: st('incInterRes'),
            },
            {
              text: st('immuneToElectroCharged'),
            },
          ],
        },
      },
    }),
    ct.headerTem('passive2', {
      canShow: unequal(dmgFormulas.passive2.burstNormalDmgInc, 0, 1),
      fields: [
        {
          node: infoMut(dmgFormulas.passive2.burstNormalDmgInc, {
            name: ct.ch('burstNormalDmgInc'),
          }),
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  lockedPassive: ct.talentTem('lockedPassive', [
    ct.condTem('lockedPassive', {
      path: condLockRevelationPath,
      value: condLockRevelation,
      teamBuff: true,
      name: st('revelation.done'),
      states: {
        on: {
          fields: [
            {
              text: st('hexerei.talentEnhance'),
            },
          ],
        },
      },
    }),
    ct.condTem('lockedPassive', {
      path: condLockStellarRadianceScPath,
      value: condLockStellarRadianceSc,
      teamBuff: true,
      canShow: lockRevelation,
      name: st('elementalReaction.polestar.inside'),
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
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      path: condC1TogetherPath,
      value: condC1Together,
      teamBuff: true,
      name: ct.ch('c1Cond'),
      canShow: equal(condLockRevelation, 'on', 1),
      states: {
        on: {
          fields: [
            {
              node: infoMut(c1Together_eleMasDisp, {
                path: 'eleMas',
                isTeamBuff: true,
              }),
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2NormHitStacksPath,
      value: condC2NormHitStacks,
      name: st('hitOp.normal'),
      states: Object.fromEntries(
        c2NormHitStacksArr.map((stack) => [
          stack,
          {
            name: st('hits', { count: stack }),
            fields: [{ node: c2_electro_dmg_ }],
          },
        ])
      ),
    }),
    ct.condTem('constellation2', {
      path: condC2TeamHitPath,
      value: condC2TeamHit,
      teamBuff: true,
      name: ct.ch('c2Cond'),
      canShow: equal(condLockRevelation, 'on', hasTogether(constant(1))),
      states: objKeyMap(c2TeamHitStacksArr, (stack) => ({
        name: st('hits', { count: stack }),
        fields: [
          {
            node: c2TeamHit_stellarconduct_dmg_disp,
          },
        ],
      })),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
