import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { absorbableEle } from '@genshin-optimizer/gi/consts'
import { greaterEq, infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1InMultitarget_shining_dmg_,
  c6FatalRounds_multi_critDMG_,
  condA1InMultitarget,
  condA1InMultitargetPath,
  condC6FatalRounds,
  condC6FatalRoundsPath,
  data,
  dm,
  dmgFormulas,
  key,
  nodeC3,
  nodeC5,
  phecElements,
} = characterFormulas.Chasca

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
          multi: i === 2 ? 2 : i === 3 ? 3 : undefined,
        }),
      })),
    },
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.fullyAimed, {
            name: ct.chg('auto.skillParams.5'),
          }),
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
          node: infoMut(dmgFormulas.skill.activationDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.pressDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shellDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        ...absorbableEle.map((ele) => ({
          node: infoMut(dmgFormulas.skill[`shiningShellDmg_${ele}`], {
            name: ct.chg('skill.skillParams.3'),
          }),
        })),
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.nsPointLimit,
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
          node: infoMut(dmgFormulas.burst.galeSplittingDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.shellDmg, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        ...absorbableEle.map((ele) => ({
          node: infoMut(dmgFormulas.burst[`radiantDmg_${ele}`], {
            name: ct.chg('burst.skillParams.2'),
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
      path: condA1InMultitargetPath,
      value: condA1InMultitarget,
      name: ct.ch('a1Cond'),
      canShow: greaterEq(phecElements, 1, 1),
      states: {
        on: {
          fields: [
            {
              node: infoMut(a1InMultitarget_shining_dmg_, {
                name: ct.ch('shining_dmg_'),
              }),
            },
          ],
        },
      },
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    {
      fields: ['anemo' as const, ...absorbableEle].map((ele) => ({
        node: infoMut(dmgFormulas.passive2[ele], {
          name: st('dmg'),
        }),
      })),
    },
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    {
      fields: absorbableEle.map((ele) => ({
        node: infoMut(dmgFormulas.constellation2[ele], {
          name: st('dmg'),
        }),
      })),
    },
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    {
      fields: absorbableEle.map((ele) => ({
        node: infoMut(dmgFormulas.constellation4[ele], {
          name: st('dmg'),
        }),
      })),
    },
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      path: condC6FatalRoundsPath,
      value: condC6FatalRounds,
      name: ct.ch('c6Cond'),
      states: {
        on: {
          fields: [
            {
              node: infoMut(c6FatalRounds_multi_critDMG_, {
                name: ct.ch('multiFire_critDMG_'),
              }),
            },
          ],
        },
      },
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
