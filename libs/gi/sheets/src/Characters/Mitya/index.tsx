import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { equal, infoMut, input, prod, sum } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  C1_MAX_BEACONS,
  a0_stellarconduct_baseDmg_,
  a1Steady_eleMasDisp,
  a4StacksArr,
  a4_critRate_,
  autoC5,
  beaconCount,
  beaconsArr,
  c1_critDMG_disp,
  c2Overload_eleMasDisp,
  c2Steady_eleMasDisp,
  c2_cryo_enemyRes_,
  c2_electro_enemyRes_,
  c6_stellarconduct_specialDmg_,
  condA0Radiance,
  condA0RadiancePath,
  condA4Stacks,
  condA4StacksPath,
  condBeacons,
  condBeaconsPath,
  condCore,
  condCorePath,
  coreActive,
  data,
  dm,
  dmgFormulas,
  gradientBeacons,
  key,
  skillC3,
} = characterFormulas.Mitya

const ct = charTemplates(key)

// kqmsim 7bdf45f: four prisms at C0, five at C1.
const BASE_MAX_BEACONS = 4

const steadyDetonationPerBeacon = infoMut(dmgFormulas.skill.steadyDetonateDmg, {
  name: ct.chg('skill.skillParams.4'),
  textSuffix: ct.ch('perBeacon'),
})
const steadyDetonationTotals = objKeyMap(beaconsArr, (count) => ({
  display: {
    skill: {
      steadyDetonationTotal: infoMut(
        prod(count, dmgFormulas.skill.steadyDetonateDmg),
        {
          name: ct.ch('steadyDetonateAll'),
          variant: 'electro',
        }
      ),
    },
  },
}))
const steadyBeaconCount = (data: UIData) =>
  data.get(condCore).value === 'steady' ? data.get(beaconCount).value : 0
// The core consumes its beacons before the hit, ending A1's EM buff.
const afterDetonationConsumption = (data: UIData) =>
  steadyBeaconCount(data) > 0
    ? data.withoutCharacterCondition(key, gradientBeacons)
    : data

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    { text: ct.chg('auto.fields.normal') },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
        }),
      })),
    },
    { text: ct.chg('auto.fields.charged') },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.dmg, {
            name: ct.chg('auto.skillParams.3'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.4'),
          value: dm.charged.stam,
        },
        {
          node: infoMut(dmgFormulas.charged.gradientDmg, {
            name: ct.chg('auto.skillParams.7'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.gradientStellarDmg, {
            name: ct.chg('auto.skillParams.8'),
            textSuffix: ct.ch('perBeacon'),
          }),
        },
        {
          canShow: (data) =>
            data.get(condCore).value === 'overloaded' &&
            data.get(beaconCount).value > 0,
          node: infoMut(
            sum(
              dmgFormulas.charged.gradientDmg,
              prod(beaconCount, dmgFormulas.charged.gradientStellarDmg)
            ),
            { name: ct.ch('gradientAll'), variant: 'electro' }
          ),
        },
      ],
    },
    { text: ct.chg('auto.fields.plunging') },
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
          node: infoMut(dmgFormulas.skill.tapDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.holdDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.steadyCoreDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.steadyConsumeDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: (data) => {
            const after = afterDetonationConsumption(data)
            return { data: after, result: after.get(steadyDetonationPerBeacon) }
          },
        },
        {
          node: (data) => {
            const total = steadyDetonationTotals[steadyBeaconCount(data)]
            if (!total) return
            const after = afterDetonationConsumption(data).child(total)
            return {
              data: after,
              result: after.get(total.display.skill.steadyDetonationTotal),
            }
          },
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
    ct.condTem('skill', {
      path: condCorePath,
      value: condCore,
      name: ct.ch('coreCond'),
      teamBuff: true,
      states: {
        steady: {
          name: ct.ch('steady'),
          fields: [
            { node: c1_critDMG_disp },
            { node: c2_cryo_enemyRes_ },
            {
              node: c2_electro_enemyRes_,
            },
            { node: c2Steady_eleMasDisp },
          ],
        },
        overloaded: {
          name: ct.ch('overloaded'),
          fields: [
            { node: c1_critDMG_disp },
            { node: c2_cryo_enemyRes_ },
            {
              node: c2_electro_enemyRes_,
            },
            { node: c2Overload_eleMasDisp },
          ],
        },
      },
    }),
    ct.condTem('skill', {
      path: condBeaconsPath,
      value: condBeacons,
      name: ct.ch('beaconsCond'),
      teamBuff: true,
      states: (data) =>
        objKeyMap(
          range(
            1,
            data.get(input.constellation).value >= 1
              ? C1_MAX_BEACONS
              : BASE_MAX_BEACONS
          ),
          (n) => ({
            name: st('stack', { count: n }),
            fields: [{ node: a1Steady_eleMasDisp }],
          })
        ),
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
          text: ct.chg('burst.skillParams.1'),
          value: dm.burst.beacons,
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
    ct.headerTem('passive1', {
      teamBuff: true,
      canShow: equal(condCore, 'steady', 1),
      fields: [{ node: a1Steady_eleMasDisp }],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condA4StacksPath,
      value: condA4Stacks,
      name: ct.ch('a4Cond'),
      states: objKeyMap(a4StacksArr, (n) => ({
        name: st('stack', { count: n }),
        fields: [
          { node: a4_critRate_ },
          { text: stg('duration'), value: 15, unit: 's' },
        ],
      })),
    }),
  ]),
  passive3: ct.talentTem('passive3', [
    ct.headerTem('passive3', {
      teamBuff: true,
      fields: [
        {
          node: a0_stellarconduct_baseDmg_,
        },
      ],
    }),
    ct.condTem('passive3', {
      path: condA0RadiancePath,
      value: condA0Radiance,
      name: st('elementalReaction.polestar.inside'),
      teamBuff: true,
      states: {
        on: {
          fields: [{ text: st('elementalReaction.stellar.gainRadianceSc') }],
        },
      },
    }),
  ]),
  passive: ct.talentTem('passive'),
  constellation1: ct.talentTem('constellation1', [
    ct.headerTem('constellation1', {
      teamBuff: true,
      canShow: equal(coreActive, 1, 1),
      fields: [{ node: c1_critDMG_disp }],
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.headerTem('constellation2', {
      teamBuff: true,
      canShow: equal(coreActive, 1, 1),
      fields: [
        { node: c2_cryo_enemyRes_ },
        {
          node: c2_electro_enemyRes_,
        },
        { node: c2Steady_eleMasDisp },
        { node: c2Overload_eleMasDisp },
      ],
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation4.dmg, {
            name: ct.ch('c4Dmg'),
          }),
        },
      ],
    },
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: autoC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    {
      fields: [
        {
          node: c6_stellarconduct_specialDmg_,
        },
      ],
    },
  ]),
}

export default new CharacterSheet(sheet, data)
