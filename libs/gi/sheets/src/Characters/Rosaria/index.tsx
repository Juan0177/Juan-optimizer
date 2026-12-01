import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { equal, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  condA1,
  condA1Path,
  condA4,
  condA4Path,
  condC1,
  condC1Path,
  condC6,
  condC6Path,
  data,
  dm,
  dmgFormulas,
  key,
  nodeA1CritInc,
  nodeA4CritBonusDisp,
  nodeC1AtkSpd,
  nodeC1NormalInc,
  nodeC3,
  nodeC5,
  nodeC6PhysShred,
} = characterFormulas.Rosaria

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i + (i < 5 ? 0 : -1)}`),
          textSuffix: i === 4 ? '(1)' : i === 5 ? '(2)' : '',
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
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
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
          node: infoMut(dmgFormulas.skill.hit1, {
            name: ct.chg('skill.skillParams.0'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.hit2, {
            name: ct.chg('skill.skillParams.0'),
            textSuffix: '(2)',
          }),
        },
        {
          text: ct.chg('skill.skillParams.1'),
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
          node: infoMut(dmgFormulas.burst.hit1, {
            name: ct.chg('burst.skillParams.0'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.hit2, {
            name: ct.chg('burst.skillParams.0'),
            textSuffix: '(2)',
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.dotDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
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
    ct.condTem('constellation6', {
      value: condC6,
      path: condC6Path,
      name: st('hitOp.skill'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: nodeC6PhysShred,
            },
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

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      name: ct.ch('a1'),
      value: condA1,
      path: condA1Path,
      states: {
        on: {
          fields: [
            {
              node: nodeA1CritInc,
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
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      name: st('afterUse.burst'),
      value: condA4,
      path: condA4Path,
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: nodeA4CritBonusDisp,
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
    ct.condTem('passive1', {
      // A1 conditional in teambuff, if A4 is active
      path: condA1Path,
      value: condA1,
      name: ct.ch('a1'),
      teamBuff: true,
      canShow: equal(condA4, 'on', 1),
      states: {
        on: {
          fields: [
            {
              node: nodeA1CritInc,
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
    ct.fieldsTem('passive2', {
      fields: [{ node: dmgFormulas.passive2.nodeA4OptTarget }],
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      value: condC1,
      path: condC1Path,
      name: st('hitOp.crit'),
      states: {
        on: {
          fields: [
            {
              node: nodeC1NormalInc,
            },
            {
              node: nodeC1AtkSpd,
            },
            {
              text: stg('duration'),
              value: dm.constellation1.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
