import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { absorbableEle } from '@genshin-optimizer/gi/consts'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1Essentials_electrocharged_dmg_,
  a1Essentials_lunarcharged_dmg_,
  a1Essentials_stellarswirl_dmg_,
  a1Essentials_swirl_dmg_,
  a4NsBurst_eleMas,
  c4AfterBurst_eleMas,
  condA1Essentials,
  condA1EssentialsPath,
  condA4NsBurst,
  condA4NsBurstPath,
  condC4AfterBurst,
  condC4AfterBurstPath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeC3,
  nodeC5,
} = characterFormulas.Ifa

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
          node: infoMut(dmgFormulas.skill.tonicDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.tonicHeal, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.nsLimit,
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
          fixed: 1,
        },
      ],
    },
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.skillDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        ...absorbableEle.map((ele) => ({
          node: infoMut(dmgFormulas.burst[ele], {
            name: ct.chg('burst.skillParams.1'),
          }),
        })),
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
    ct.condTem('passive1', {
      path: condA1EssentialsPath,
      value: condA1Essentials,
      name: ct.ch('a1Cond'),
      teamBuff: true,
      states: (data) => {
        const maxEss =
          data.get(input.constellation).value >= 2
            ? dm.passive1.maxEssentials + dm.constellation2.essentialsLimitInc
            : dm.passive1.maxEssentials
        return objKeyMap(range(10, maxEss, 10), (ess) => ({
          name: st('points', { count: ess }),
          fields: [
            {
              node: a1Essentials_swirl_dmg_,
            },
            {
              node: a1Essentials_electrocharged_dmg_,
            },
            {
              node: a1Essentials_lunarcharged_dmg_,
            },
            {
              node: a1Essentials_stellarswirl_dmg_,
            },
          ],
        }))
      },
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          text: ct.ch('c2Text'),
          value: dm.constellation2.essentialsLimitInc,
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condA4NsBurstPath,
      value: condA4NsBurst,
      name: st('nightsoul.partyBurst'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: a4NsBurst_eleMas,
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
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      path: condC4AfterBurstPath,
      value: condC4AfterBurst,
      teamBuff: true,
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            {
              node: c4AfterBurst_eleMas,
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
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.dmg, { name: st('dmg') }),
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
