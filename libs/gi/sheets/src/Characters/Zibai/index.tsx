import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { greaterEq, infoMut, tally } from '@genshin-optimizer/gi/wr'
import { stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0_lunarcrystallize_baseDmg_,
  a1Moonfall_stride_dmgInc,
  a4Geo_def_,
  a4Hydro_eleMas,
  burstC5,
  c1FirstStride_stride_lunarcrystallize_dmg_,
  c2Moonfall_stride_dmgInc,
  c2ShiftMode_lunarcrystallize_dmg_,
  c4Splendor_shift_mult_,
  c6PointArr,
  c6Point_lunar_specialDmg_,
  condA1Moonfall,
  condA1MoonfallPath,
  condC1FirstStride,
  condC1FirstStridePath,
  condC2ShiftMode,
  condC2ShiftModePath,
  condC4Splendor,
  condC4SplendorPath,
  condC6Point,
  condC6PointPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
} = characterFormulas.Zibai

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
          node: infoMut(dmgFormulas.skill.shift1Dmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shift2Dmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shift3Dmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shift4Dmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shift4GleamDmg, {
            name: ct.chg('skill.skillParams.7'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shiftCaDmg, {
            name: ct.chg('skill.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.stride1Dmg, {
            name: ct.chg('skill.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.stride2Dmg, {
            name: ct.chg('skill.skillParams.6'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.8'),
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
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.skill1Dmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.skill2Dmg, {
            name: ct.chg('burst.skillParams.1'),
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

  passive1: ct.talentTem('passive1', [
    ct.condTem('passive1', {
      path: condA1MoonfallPath,
      value: condA1Moonfall,
      name: ct.ch('a1Cond'),
      states: {
        on: {
          fields: [
            {
              node: a1Moonfall_stride_dmgInc,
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
      fields: [
        {
          node: c2Moonfall_stride_dmgInc,
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    {
      fields: [
        {
          node: a4Geo_def_,
        },
        {
          node: a4Hydro_eleMas,
        },
      ],
    },
  ]),
  passive3: ct.talentTem('passive3', [
    ct.headerTem('passive3', {
      teamBuff: true,
      fields: [
        {
          node: a0_lunarcrystallize_baseDmg_,
        },
      ],
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      path: condC1FirstStridePath,
      value: condC1FirstStride,
      name: ct.ch('c1Cond'),
      states: {
        on: {
          fields: [
            {
              node: c1FirstStride_stride_lunarcrystallize_dmg_,
            },
          ],
        },
      },
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2ShiftModePath,
      value: condC2ShiftMode,
      name: ct.ch('c2Cond'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: c2ShiftMode_lunarcrystallize_dmg_,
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
    ct.condTem('constellation4', {
      path: condC4SplendorPath,
      value: condC4Splendor,
      name: ct.ch('c4Cond'),
      canShow: greaterEq(tally.moonsign, 2, 1),
      states: {
        on: {
          fields: [
            {
              node: c4Splendor_shift_mult_,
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
    ct.condTem('constellation6', {
      path: condC6PointPath,
      value: condC6Point,
      name: ct.ch('c6Cond'),
      states: objKeyMap(c6PointArr, (point) => ({
        name: `${point}`,
        fields: [
          {
            node: c6Point_lunar_specialDmg_,
          },
          {
            text: stg('duration'),
            value: dm.constellation6.duration,
            unit: 's',
          },
        ],
      })),
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
