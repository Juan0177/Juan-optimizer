import { any, characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  sum,
  tally,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1Dark_melt_dmg_,
  a1Dark_vaporize_dmg_,
  a1WhiteActive,
  a1White_anemo_enemyRes_,
  a1White_dendro_enemyRes_,
  a1White_electro_enemyRes_,
  a1White_geo_enemyRes_,
  a1White_pyro_enemyRes_,
  a4Stack_burstPeriodic_mult_,
  burstC3,
  c1StacksDark_burst_dmgInc,
  c1StacksWhite_burst_dmgIncDisp,
  c1StacksWhite_charged_dmgIncDisp,
  c1StacksWhite_normal_dmgIncDisp,
  c1StacksWhite_plunging_dmgIncDisp,
  c1StacksWhite_skill_dmgIncDisp,
  c2AfterBurst_anemo_dmg_,
  c2AfterBurst_cryo_dmg_,
  c2AfterBurst_dendro_dmg_,
  c2AfterBurst_electro_dmg_,
  c2AfterBurst_geo_dmg_,
  c2AfterBurst_hydro_dmg_,
  c2AfterBurst_pyro_dmg_,
  c4_burst_dmg_,
  c6LightBurstHit_defRed_,
  c6_burst_defIgn_,
  c6_dark_burst_defIgn_,
  condA1WhiteAnemo,
  condA1WhiteAnemoPath,
  condA1WhiteDendro,
  condA1WhiteDendroPath,
  condA1WhiteElectro,
  condA1WhiteElectroPath,
  condA1WhiteGeo,
  condA1WhiteGeoPath,
  condA1WhiteRes,
  condA1WhiteResPath,
  condA4Stack,
  condA4StackPath,
  condBurstForm,
  condBurstFormPath,
  condC1Stacks,
  condC1StacksPath,
  condC2AfterBurst,
  condC2AfterBurstPath,
  condC2Cryo,
  condC2CryoPath,
  condC2Hydro,
  condC2HydroPath,
  condC6LightBurstHit,
  condC6LightBurstHitPath,
  condLockHomework,
  condLockHomeworkPath,
  data,
  dm,
  dmgFormulas,
  key,
  lockDark_melt_dmg_,
  lockDark_vaporize_dmg_,
  lockHomework_hexerei,
  lockWhite_anemo_enemyRes_,
  lockWhite_dendro_enemyRes_,
  lockWhite_electro_enemyRes_,
  lockWhite_geo_enemyRes_,
  lockWhite_pyro_enemyRes_,
  skillC5,
} = characterFormulas.Durin

const ct = charTemplates(key, lockHomework_hexerei)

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
          node: infoMut(dmgFormulas.skill.purityDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.darkDmg1, {
            name: ct.chg('skill.skillParams.1'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.darkDmg2, {
            name: ct.chg('skill.skillParams.1'),
            textSuffix: '(2)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.darkDmg3, {
            name: ct.chg('skill.skillParams.1'),
            textSuffix: '(3)',
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: (data) =>
            dm.skill.energyRegen[data.get(input.total.skillIndex).value],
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
          node: infoMut(dmgFormulas.burst.purityDmg1, {
            name: ct.chg('burst.skillParams.0'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.purityDmg2, {
            name: ct.chg('burst.skillParams.0'),
            textSuffix: '(2)',
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.purityDmg3, {
            name: ct.chg('burst.skillParams.0'),
            textSuffix: '(3)',
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.darkDmg1, {
            name: ct.chg('burst.skillParams.1'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.darkDmg2, {
            name: ct.chg('burst.skillParams.1'),
            textSuffix: '(2)',
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.darkDmg3, {
            name: ct.chg('burst.skillParams.1'),
            textSuffix: '(3)',
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.whiteDmg, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.decayDmg, {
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
    ct.condTem('burst', {
      path: condBurstFormPath,
      value: condBurstForm,
      name: ct.ch('burstForm'),
      teamBuff: true,
      states: {
        white: {
          name: ct.ch('whiteForm'),
          fields: [
            {
              text: ct.chg('burst.skillParams.4'),
              value: dm.burst.whiteDuration,
              unit: 's',
            },
          ],
        },
        dark: {
          name: ct.ch('darkForm'),
          fields: [
            {
              text: ct.chg('burst.skillParams.5'),
              value: dm.burst.darkDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      path: condA1WhiteResPath,
      value: condA1WhiteRes,
      canShow: equal(condA1WhiteRes, 'on', 1),
      teamBuff: true,
      name: ct.ch('whiteForm'),
      states: {
        on: {
          fields: [],
        },
      },
    }),
    ct.condTem('passive1', {
      canShow: equal(a1WhiteActive, 1, 1),
      teamBuff: true,
      states: {
        dendro: {
          path: condA1WhiteDendroPath,
          value: condA1WhiteDendro,
          name: ct.ch('a1Dendro'),
          fields: [],
        },
        electro: {
          path: condA1WhiteElectroPath,
          value: condA1WhiteElectro,
          name: st('elementalReaction.team.overload'),
          fields: [],
        },
        anemo: {
          path: condA1WhiteAnemoPath,
          value: condA1WhiteAnemo,
          name: ct.ch('a1Anemo'),
          fields: [],
        },
        geo: {
          path: condA1WhiteGeoPath,
          value: condA1WhiteGeo,
          name: ct.ch('a1Geo'),
          fields: [],
        },
      },
    }),
    ct.fieldsTem('passive1', {
      canShow: equal(
        a1WhiteActive,
        1,
        greaterEq(
          sum(
            equal(condA1WhiteDendro, 'dendro', 1),
            equal(condA1WhiteElectro, 'electro', 1),
            equal(condA1WhiteAnemo, 'anemo', 1),
            equal(condA1WhiteGeo, 'geo', 1)
          ),
          1,
          1
        )
      ),
      teamBuff: true,
      fields: [
        {
          node: a1White_pyro_enemyRes_,
        },
        {
          node: a1White_dendro_enemyRes_,
        },
        {
          node: a1White_electro_enemyRes_,
        },
        {
          node: a1White_anemo_enemyRes_,
        },
        {
          node: a1White_geo_enemyRes_,
        },
        {
          text: stg('duration'),
          value: dm.passive1.duration,
          unit: 's',
        },
      ],
    }),
    ct.fieldsTem('passive1', {
      fields: [
        {
          node: a1Dark_vaporize_dmg_,
        },
        {
          node: a1Dark_melt_dmg_,
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condA4StackPath,
      value: condA4Stack,
      name: ct.ch('a4Cond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(a4Stack_burstPeriodic_mult_, {
                name: ct.ch('burstPeriodic_mult_'),
              }),
            },
          ],
        },
      },
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  lockedPassive: ct.talentTem('lockedPassive', [
    ct.condTem('lockedPassive', {
      path: condLockHomeworkPath,
      value: condLockHomework,
      teamBuff: true,
      name: st('hexerei.homeworkDone'),
      states: {
        on: {
          fields: [
            {
              text: st('hexerei.becomeHexerei', {
                val: `$t(charNames_gen:${key})`,
              }),
            },
            {
              text: st('hexerei.talentEnhance'),
            },
          ],
        },
      },
    }),
    ct.headerTem('lockedPassive', {
      teamBuff: true,
      canShow: greaterEq(
        tally.hexerei,
        2,
        greaterEq(
          input.asc,
          1,
          equal(
            a1WhiteActive,
            1,
            greaterEq(
              sum(
                equal(condA1WhiteDendro, 'dendro', 1),
                equal(condA1WhiteElectro, 'electro', 1),
                equal(condA1WhiteAnemo, 'anemo', 1),
                equal(condA1WhiteGeo, 'geo', 1)
              ),
              1,
              lockHomework_hexerei
            )
          )
        )
      ),
      fields: [
        {
          node: lockWhite_pyro_enemyRes_,
        },
        {
          node: lockWhite_dendro_enemyRes_,
        },
        {
          node: lockWhite_electro_enemyRes_,
        },
        {
          node: lockWhite_anemo_enemyRes_,
        },
        {
          node: lockWhite_geo_enemyRes_,
        },
        {
          text: stg('duration'),
          value: dm.passive1.duration,
          unit: 's',
        },
      ],
    }),
    ct.headerTem('lockedPassive', {
      canShow: greaterEq(
        tally.hexerei,
        2,
        equal(
          condBurstForm,
          'dark',
          equal(condBurstForm, 'dark', lockHomework_hexerei)
        )
      ),
      fields: [
        {
          node: lockDark_vaporize_dmg_,
        },
        {
          node: lockDark_melt_dmg_,
        },
      ],
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      path: condC1StacksPath,
      value: condC1Stacks,
      name: ct.ch('c1Cond'),
      teamBuff: true,
      canShow: equal(condBurstForm, 'white', 1),
      states: {
        on: {
          fields: [
            {
              node: c1StacksWhite_normal_dmgIncDisp,
            },
            {
              node: c1StacksWhite_charged_dmgIncDisp,
            },
            {
              node: c1StacksWhite_plunging_dmgIncDisp,
            },
            {
              node: c1StacksWhite_skill_dmgIncDisp,
            },
            {
              node: c1StacksWhite_burst_dmgIncDisp,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation1', {
      path: condC1StacksPath,
      value: condC1Stacks,
      name: ct.ch('c1Cond'),
      teamBuff: true,
      canShow: equal(condBurstForm, 'dark', 1),
      states: {
        on: {
          fields: [
            {
              node: c1StacksDark_burst_dmgInc,
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2AfterBurstPath,
      value: condC2AfterBurst,
      teamBuff: true,
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [],
        },
      },
    }),
    ct.condTem('constellation2', {
      canShow: equal(condC2AfterBurst, 'on', 1),
      teamBuff: true,
      states: {
        hydro: {
          path: condC2HydroPath,
          value: condC2Hydro,
          name: st('elementalReaction.team.vaporize'),
          fields: [],
        },
        cryo: {
          path: condC2CryoPath,
          value: condC2Cryo,
          name: st('elementalReaction.team.melt'),
          fields: [],
        },
        dendro: {
          path: condA1WhiteDendroPath,
          value: condA1WhiteDendro,
          name: ct.ch('a1Dendro'),
          fields: [],
        },
        electro: {
          path: condA1WhiteElectroPath,
          value: condA1WhiteElectro,
          name: st('elementalReaction.team.overload'),
          fields: [],
        },
        anemo: {
          path: condA1WhiteAnemoPath,
          value: condA1WhiteAnemo,
          name: ct.ch('a1Anemo'),
          fields: [],
        },
        geo: {
          path: condA1WhiteGeoPath,
          value: condA1WhiteGeo,
          name: ct.ch('a1Geo'),
          fields: [],
        },
      },
    }),
    ct.fieldsTem('constellation2', {
      teamBuff: true,
      canShow: equal(
        condC2AfterBurst,
        'on',
        greaterEq(
          sum(
            equal(condC2Hydro, 'hydro', 1),
            equal(condC2Cryo, 'cryo', 1),
            equal(condA1WhiteDendro, 'dendro', 1),
            equal(condA1WhiteElectro, 'electro', 1),
            equal(condA1WhiteAnemo, 'anemo', 1),
            equal(condA1WhiteGeo, 'geo', 1)
          ),
          1,
          1
        )
      ),
      fields: [
        {
          node: c2AfterBurst_hydro_dmg_,
        },
        {
          node: c2AfterBurst_cryo_dmg_,
        },
        {
          node: c2AfterBurst_pyro_dmg_,
        },
        {
          node: c2AfterBurst_dendro_dmg_,
        },
        {
          node: c2AfterBurst_electro_dmg_,
        },
        {
          node: c2AfterBurst_anemo_dmg_,
        },
        {
          node: c2AfterBurst_geo_dmg_,
        },
        {
          text: stg('duration'),
          value: dm.constellation2.buffDuration,
          unit: 's',
        },
      ],
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    {
      fields: [
        {
          node: c4_burst_dmg_,
        },
      ],
    },
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          node: infoMut(c6_burst_defIgn_, { name: ct.ch('burst_defIgn_') }),
        },
        {
          node: infoMut(c6_dark_burst_defIgn_, {
            name: ct.ch('dark_burst_defIgn_'),
          }),
        },
      ],
    }),
    ct.condTem('constellation6', {
      path: condC6LightBurstHitPath,
      value: condC6LightBurstHit,
      teamBuff: true,
      canShow: any(
        1,
        equal(condBurstForm, 'white', 1),
        equal(condC6LightBurstHit, 'on', 1)
      ),
      name: st('hitOp.burst'),
      states: {
        on: {
          fields: [
            {
              node: c6LightBurstHit_defRed_,
            },
            {
              text: stg('duration'),
              value: dm.constellation6.lightDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
