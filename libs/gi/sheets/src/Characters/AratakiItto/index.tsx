import { range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut, min, prod, tally } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  allNodeBurstRes,
  condBurst,
  condBurstPath,
  condC4,
  condC4Path,
  condP1,
  condP1Path,
  data,
  dm,
  dmgFormulas,
  key,
  nodeA4Bonus,
  nodeBurstAtk,
  nodeBurstAtkSpd,
  nodeC3,
  nodeC4Atk,
  nodeC4Def,
  nodeC5,
  nodeC6CritDMG,
  nodeP1AtkSpd,
} = characterFormulas.AratakiItto

const ct = charTemplates(key)
const nodeC2BurstRed = prod(min(tally.geo, 3), dm.constellation2.burstCdRed)
const nodeC2EnergyRegen = prod(min(tally.geo, 3), dm.constellation2.energyRegen)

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
          node: infoMut(dmgFormulas.charged.akSlash, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.akFinal, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: dm.ss.duration,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.charged.sSlash, {
            name: ct.chg('auto.skillParams.7'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.8'),
          value: dm.charged.stam,
        },
      ],
    },
    ct.condTem('passive1', {
      name: ct.ch('a1.name'),
      value: condP1,
      path: condP1Path,
      states: Object.fromEntries(
        range(1, dm.passive1.maxStacks).map((i) => [
          i,
          {
            name: st('stack_one', { count: i }),
            fields: [
              {
                node: nodeP1AtkSpd,
              },
            ],
          },
        ])
      ),
    }),
    ct.headerTem('passive2', {
      fields: [
        {
          node: infoMut(nodeA4Bonus, { name: ct.ch('a4:dmgInc') }),
        },
      ],
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          node: nodeC6CritDMG,
        },
      ],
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
          node: infoMut(dmgFormulas.skill.hp, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.duration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.3'),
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
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: dm.burst.cost,
        },
      ],
    },
    ct.condTem('burst', {
      name: st('afterUse.burst'),
      value: condBurst,
      path: condBurstPath,
      states: {
        on: {
          fields: [
            {
              text: st('infusion.geo'),
              variant: 'geo',
            },
            {
              node: nodeBurstAtkSpd,
            },
            ...Object.values(allNodeBurstRes).map((node) => ({ node })),
            {
              node: nodeBurstAtk,
            },
            {
              text: ct.chg('burst.skillParams.2'),
              value: dm.burst.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation1', {
      fields: [
        {
          text: ct.ch('c1.initialGain'),
          value: dm.constellation1.initialStacks,
        },
        {
          text: ct.ch('c1.timedGain'),
          value: dm.constellation1.timedStacks,
        },
      ],
      canShow: equal(condBurst, 'on', 1),
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          text: st('burstCDRed'),
          value: (data) => data.get(nodeC2BurstRed).value,
          unit: 's',
          fixed: 1,
        },
        {
          text: stg('energyRegen'),
          value: (data) => data.get(nodeC2EnergyRegen).value,
        },
      ],
      canShow: equal(condBurst, 'on', 1),
    }),
    ct.condTem('constellation4', {
      name: ct.ch('c4.name'),
      teamBuff: true,
      value: condC4,
      path: condC4Path,
      states: {
        on: {
          fields: [
            {
              node: nodeC4Atk,
            },
            {
              node: nodeC4Def,
            },
            {
              text: stg('duration'),
              value: dm.constellation4.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    { fields: [{ node: nodeC6CritDMG }] },
  ]),
}

export default new CharacterSheet(sheet, data)
