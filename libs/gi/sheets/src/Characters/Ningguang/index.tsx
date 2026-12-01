import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  condA4,
  condA4Path,
  condC4,
  condC4Path,
  data,
  dm,
  dmgFormulas,
  key,
  nodeA4GeoDmgBonus_,
  nodeC3,
  nodeC5,
  nodesC4,
} = characterFormulas.Ningguang

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.normal[0], {
            name: ct.chg('auto.skillParams.0'),
          }),
        },
      ],
    },
    ct.headerTem('constellation1', {
      fields: [
        {
          text: ct.ch('aoeGems'),
        },
      ],
    }),
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.baseDmg, {
            name: ct.chg('auto.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.jadeDmg, {
            name: ct.chg('auto.skillParams.2'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.3'),
          value: dm.charged.stamina,
        },
      ],
    },
    ct.headerTem('passive1', {
      fields: [
        {
          text: ct.ch('starJadeStaminaCost'),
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
          node: infoMut(dmgFormulas.skill.screenHp, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.burst.cd,
          unit: 's',
        },
      ],
    },
    ct.headerTem('constellation2', {
      fields: [
        {
          text: ct.ch('skillReset'),
        },
      ],
    }),
    ct.condTem('passive2', {
      teamBuff: true,
      value: condA4,
      path: condA4Path,
      name: ct.ch('a4toggle'),
      states: {
        on: {
          fields: [
            {
              node: nodeA4GeoDmgBonus_,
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
    ct.condTem('constellation4', {
      teamBuff: true,
      value: condC4,
      path: condC4Path,
      name: ct.ch('c4toggle'),
      states: {
        on: {
          fields: Object.values(nodesC4).map((n) => ({ node: n })),
        },
      },
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.gemDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.1'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.headerTem('constellation6', {
      fields: [
        {
          text: ct.ch('c6bonus'),
          value: 7,
        },
      ],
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
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
