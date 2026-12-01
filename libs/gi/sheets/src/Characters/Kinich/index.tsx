import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a4StacksArr,
  a4Stacks_cannon_dmgInc,
  burstC5,
  c1Cannon_critDMG_,
  c2FirstHit_cannon_dmg_,
  c2Hit_dendro_enemyRes_,
  c4_burst_dmg_,
  condA4Stacks,
  condA4StacksPath,
  condC2FirstHit,
  condC2FirstHitPath,
  condC2Hit,
  condC2HitPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
} = characterFormulas.Kinich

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
          node: infoMut(dmgFormulas.skill.shotDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.cannonDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.pointLimit,
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('passive2', {
      value: condA4Stacks,
      path: condA4StacksPath,
      name: ct.ch('a4Cond'),
      states: objKeyMap(a4StacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: infoMut(a4Stacks_cannon_dmgInc, {
              name: ct.ch('cannon_dmgInc'),
            }),
          },
          {
            text: st('triggerQuota'),
            value: 1,
          },
          {
            text: stg('duration'),
            value: dm.passive2.duration,
            unit: 's',
          },
        ],
      })),
    }),
    ct.headerTem('constellation1', {
      fields: [
        {
          node: infoMut(c1Cannon_critDMG_, { name: ct.ch('cannon_critDMG_') }),
        },
      ],
    }),
    ct.headerTem('constellation2', {
      path: condC2HitPath,
      value: condC2Hit,
      teamBuff: true,
      name: st('hitOp.skill'),
      states: {
        on: {
          fields: [
            {
              node: c2Hit_dendro_enemyRes_,
            },
            {
              text: stg('duration'),
              value: dm.constellation2.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('constellation2', {
      path: condC2FirstHitPath,
      value: condC2FirstHit,
      name: ct.ch('c2Cond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(c2FirstHit_cannon_dmg_, {
                name: ct.ch('cannon_dmg_'),
              }),
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.dmg, { name: st('dmg') }),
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
          node: infoMut(dmgFormulas.burst.laserDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.2'),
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
    ct.headerTem('constellation4', {
      fields: [
        {
          node: c4_burst_dmg_,
        },
      ],
    }),
  ]),

  passive: ct.talentTem('passive'),
  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
