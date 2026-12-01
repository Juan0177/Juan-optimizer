import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  equal,
  greaterEq,
  infoMut,
  lessThan,
  sum,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1_normal_dmg_,
  a1_plunging_dmg_,
  a4_nsBurst_def_,
  burstC5,
  c2_sourceActive_cryo_critDMG_disp,
  c2_sourceActive_geo_all_dmg_,
  c2_sourceActive_hydro_hp_disp,
  c2_sourceActive_pyro_atk_disp,
  c4_charged_dmgInc,
  c4_normal_dmgInc,
  c4_plunging_dmgInc,
  c6Imperishable_normal_dmgInc,
  c6Imperishable_plunging_dmgInc,
  condC4Blooming,
  condC4BloomingPath,
  condC6Imperishable,
  condC6ImperishablePath,
  condNsBlessing,
  condNsBlessingPath,
  condNsBurst,
  condNsBurstPath,
  condSourceActive,
  condSourceActivePath,
  convertedSources,
  data,
  dm,
  dmgFormulas,
  geoSourcePossible,
  key,
  skillC3,
  sourceActive_geo_enemyRes_,
  sourceActive_other_enemyRes_,
} = characterFormulas.Xilonen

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
          multi: i === 1 ? 2 : undefined,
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
          text: ct.chg('auto.skillParams.4'),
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
    {
      text: ct.chg('auto.fields.nightsoul'),
    },
    {
      fields: [
        ...dm.nightsoul.hitArr.map((_, i) => ({
          node: infoMut(dmgFormulas.normal[`ns${i}`], {
            name: ct.chg(`auto.skillParams.${i + 7}`),
          }),
        })),
        {
          node: infoMut(dmgFormulas.plunging.ns_dmg, {
            name: ct.ch('ns_dmg'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging.ns_low, {
            name: ct.ch('ns_low'),
          }),
        },
        {
          node: infoMut(dmgFormulas.plunging.ns_high, {
            name: ct.ch('ns_high'),
          }),
        },
      ],
    },
    ct.headerTem('passive1', {
      canShow: lessThan(convertedSources, 2, 1),
      fields: [
        {
          node: a1_normal_dmg_,
        },
        {
          node: a1_plunging_dmg_,
        },
      ],
    }),
  ]),

  skill: ct.talentTem('skill', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.rushDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.nsPointTimeLimit,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.nsPointLimit,
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      path: condSourceActivePath,
      value: condSourceActive,
      name: ct.ch('sourceCond'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              text: ct.ch('sourceActive'),
            },
            {
              text: stg('duration'),
              value: dm.skill.sourceDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('skill', {
      path: condNsBlessingPath,
      value: condNsBlessing,
      name: st('nightsoul.blessing'),
      canShow: equal(geoSourcePossible, 1, 1),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              text: ct.ch('geoSourceActive'),
            },
          ],
        },
      },
    }),
    ct.headerTem('skill', {
      teamBuff: true,
      fields: [
        {
          node: sourceActive_geo_enemyRes_,
        },
        ...Object.values(sourceActive_other_enemyRes_).map((node) => ({
          node,
        })),
      ],
    }),
    ct.headerTem('constellation2', {
      teamBuff: true,
      // Only show when any Source Sample is active
      canShow: greaterEq(
        sum(
          lessThan(sourceActive_geo_enemyRes_, -0.01, 1),
          greaterEq(convertedSources, 0, equal(condSourceActive, 'on', 1))
        ),
        1,
        1
      ),
      fields: [
        {
          canShow: (data) => data.get(geoSourcePossible).value === 1,
          text: ct.ch('geoSourceActive'),
        },
        {
          node: infoMut(
            { ...c2_sourceActive_geo_all_dmg_ },
            { variant: 'geo' }
          ),
        },
        {
          node: infoMut(
            { ...c2_sourceActive_pyro_atk_disp },
            { variant: 'pyro' }
          ),
        },
        {
          node: infoMut(
            { ...c2_sourceActive_hydro_hp_disp },
            { variant: 'hydro' }
          ),
        },
        {
          node: infoMut(
            { ...c2_sourceActive_cryo_critDMG_disp },
            { variant: 'cryo' }
          ),
        },
      ],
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
          node: infoMut(dmgFormulas.burst.heal, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: stg('duration'),
          value: dm.burst.healDuration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.burst.beatDmg, {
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

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      value: condNsBurst,
      path: condNsBurstPath,
      name: st('nightsoul.partyBurst'),
      states: {
        on: {
          fields: [
            {
              node: a4_nsBurst_def_,
            },
            {
              text: stg('duration'),
              value: dm.passive2.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      value: condC4Blooming,
      path: condC4BloomingPath,
      teamBuff: true,
      name: ct.ch('c4Cond'),
      states: {
        on: {
          fields: [
            {
              node: c4_normal_dmgInc,
            },
            {
              node: c4_charged_dmgInc,
            },
            {
              node: c4_plunging_dmgInc,
            },
            {
              text: st('triggerQuota'),
              value: dm.constellation4.triggerQuota,
            },
            {
              text: stg('duration'),
              value: dm.constellation4.duration,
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
          node: infoMut(dmgFormulas.constellation6.heal, {
            name: stg('healing'),
          }),
        },
      ],
    }),
    ct.condTem('constellation6', {
      path: condC6ImperishablePath,
      value: condC6Imperishable,
      name: ct.ch('c6Cond'),
      states: {
        on: {
          fields: [
            {
              node: c6Imperishable_normal_dmgInc,
            },
            {
              node: c6Imperishable_plunging_dmgInc,
            },
            {
              text: stg('duration'),
              value: dm.constellation6.duration,
              unit: 's',
            },
            {
              text: stg('cd'),
              value: dm.constellation6.cd,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
