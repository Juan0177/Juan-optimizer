import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1NsFreezeMelt_hydro_enemyRes_,
  a1NsFreezeMelt_pyro_enemyRes_,
  a4FrostfallStorm_dmgInc,
  a4IceStorm_dmgInc,
  burstC5,
  c1BladeConsume_dmgInc_disp,
  c2EleMas,
  c2NsFreezeMelt_hydro_enemyRes_,
  c2NsFreezeMelt_pyro_enemyRes_,
  c2ShieldEleMas_disp,
  c6NsConsumedArr,
  c6NsConsumed_all_dmg_,
  c6NsConsumed_hydro_dmg_,
  c6NsConsumed_pyro_dmg_,
  condA1NsFreezeMelt,
  condA1NsFreezeMeltPath,
  condC1BladeConsume,
  condC1BladeConsumePath,
  condC2ShieldEleMas,
  condC2ShieldEleMasPath,
  condC6NsConsumed,
  condC6NsConsumedPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
} = characterFormulas.Citlali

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
  ]),

  skill: ct.talentTem('skill', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.skill.obsidianDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shield, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shieldCryo, {
            name: st('dmgAbsorption.cryo'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.shieldDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.shieldDuration, // TODO: maybe a new value for this?
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.nsConsumption,
          unit: '/s',
        },
        {
          node: infoMut(dmgFormulas.skill.frostfallStormDmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.6'),
          value: dm.skill.nsLimit,
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.headerTem('passive2', {
      fields: [
        {
          node: infoMut(a4FrostfallStorm_dmgInc, {
            name: ct.ch('frostfallStorm_dmgInc'),
          }),
        },
      ],
    }),
    ct.condTem('constellation6', {
      path: condC6NsConsumedPath,
      value: condC6NsConsumed,
      teamBuff: true,
      name: st('nightsoul.consumed'),
      states: objKeyMap(c6NsConsumedArr, (ns) => ({
        name: st('points', { count: ns }),
        fields: [
          {
            node: c6NsConsumed_pyro_dmg_,
          },
          {
            node: c6NsConsumed_hydro_dmg_,
          },
          {
            node: c6NsConsumed_all_dmg_,
          },
        ],
      })),
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.iceStormDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.1'),
          value: dm.burst.iceStormNsGain,
        },
        {
          node: infoMut(dmgFormulas.burst.skullDmg, {
            name: ct.chg('burst.skillParams.2'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.skullNsGain,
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
    ct.headerTem('passive2', {
      fields: [
        {
          node: infoMut(a4IceStorm_dmgInc, { name: ct.ch('iceStorm_dmgInc') }),
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      value: condA1NsFreezeMelt,
      path: condA1NsFreezeMeltPath,
      teamBuff: true,
      name: ct.ch('a1Cond'),
      states: {
        on: {
          fields: [
            {
              node: a1NsFreezeMelt_pyro_enemyRes_,
            },
            {
              node: a1NsFreezeMelt_hydro_enemyRes_,
            },
            {
              text: stg('duration'),
              value: dm.passive1.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation2', {
      canShow: equal(condA1NsFreezeMelt, 'on', 1),
      teamBuff: true,
      fields: [
        {
          node: c2NsFreezeMelt_pyro_enemyRes_,
        },
        {
          node: c2NsFreezeMelt_hydro_enemyRes_,
        },
        {
          text: stg('duration'),
          value: dm.constellation2.duration,
          unit: 's',
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      path: condC1BladeConsumePath,
      value: condC1BladeConsume,
      teamBuff: true,
      name: ct.ch('c1Cond'),
      states: {
        on: {
          fields: [
            ...Object.values(c1BladeConsume_dmgInc_disp).map((node) => ({
              node,
            })),
            {
              text: st('triggerQuota'),
              value: dm.constellation1.triggerQuota,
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
          node: c2EleMas,
        },
      ],
    }),
    ct.condTem('constellation2', {
      path: condC2ShieldEleMasPath,
      value: condC2ShieldEleMas,
      teamBuff: true,
      name: ct.ch('c2Cond'),
      states: {
        on: {
          fields: [
            {
              node: c2ShieldEleMas_disp,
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
    {
      fields: [
        { node: infoMut(dmgFormulas.constellation4.dmg, { name: st('dmg') }) },
      ],
    },
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
