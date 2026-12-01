import { objKeyMap } from '@genshin-optimizer/common/util'
import { any, characterFormulas } from '@genshin-optimizer/engine/formulas'
import { absorbableEle } from '@genshin-optimizer/gi/consts'
import { greaterEq, infoMut, tally, unequal } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1Phec_anemo_dmg_,
  a1Phec_cryo_dmg_,
  a1Phec_electro_dmg_,
  a1Phec_hydro_dmg_,
  a1Phec_pyro_dmg_,
  a1Phec_sturm_mult_,
  a4StacksArr,
  a4Stacks_sturm_dmg_,
  burstC5,
  c4Swirls_anemo_dmg_,
  c4Swirls_ele_dmg_,
  c6Stacks_critDMG_,
  condA4Stacks,
  condA4StacksPath,
  condC4SwirlPaths,
  condC4Swirls,
  condLockHomework,
  condLockHomeworkPath,
  data,
  dm,
  dmgFormulas,
  key,
  phecElement,
  skillC3,
} = characterFormulas.Varka

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: Object.values(dmgFormulas.normal).map((node, i) => ({
        node: infoMut(node, {
          name: ct.chg(
            `auto.skillParams.${i === 0 ? i : i - Math.floor(i / 2)}`
          ),
          textSuffix: i === 0 ? undefined : `(${((i - 1) % 2) + 1})`,
        }),
      })),
    },
    {
      text: ct.chg('auto.fields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.dmg1, {
            name: ct.chg('auto.skillParams.5'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.dmg2, {
            name: ct.chg('auto.skillParams.5'),
            textSuffix: '(2)',
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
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
          node: infoMut(dmgFormulas.skill.skillDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        ...Object.entries(dmgFormulas.normal).map(([key], i) => ({
          node: infoMut(dmgFormulas.skill[key], {
            name: ct.chg(
              `skill.skillParams.${i === 0 ? 4 : i + 4 - Math.floor(i / 2)}`
            ),
            textSuffix: i === 0 ? undefined : `(${((i - 1) % 2) + 1})`,
          }),
        })),
        {
          node: infoMut(dmgFormulas.skill.ca1, {
            name: ct.chg('skill.skillParams.9'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.ca2, {
            name: ct.chg('skill.skillParams.9'),
            textSuffix: '(2)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.fourWind1, {
            name: ct.chg('skill.skillParams.10'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.fourWind2, {
            name: ct.chg('skill.skillParams.10'),
            textSuffix: '(2)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.azure1, {
            name: ct.chg('skill.skillParams.11'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.azure2, {
            name: ct.chg('skill.skillParams.11'),
            textSuffix: '(2)',
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.skillDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.1'),
          value: dm.skill.skillPressCd,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.skillHoldCd,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.12'),
          value: dm.skill.fourWindCd,
          unit: 's',
        },
      ],
    },
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.dmg1, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.dmg2, {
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
    ct.fieldsTem('passive1', {
      canShow: any(
        1,
        unequal(phecElement, 'physical', 1),
        greaterEq(tally.anemo, 2, 1)
      ),
      fields: [
        {
          node: a1Phec_anemo_dmg_,
        },
        {
          node: a1Phec_pyro_dmg_,
        },
        {
          node: a1Phec_hydro_dmg_,
        },
        {
          node: a1Phec_electro_dmg_,
        },
        {
          node: a1Phec_cryo_dmg_,
        },
        {
          canShow: (data) => data.get(a1Phec_sturm_mult_).value > 1,
          node: infoMut(a1Phec_sturm_mult_, { name: ct.ch('sturm_mult_') }),
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condA4StacksPath,
      value: condA4Stacks,
      name: st('stacks'),
      states: objKeyMap(a4StacksArr, (stack) => ({
        name: st('stack', { count: stack }),
        fields: [
          {
            node: infoMut(a4Stacks_sturm_dmg_, {
              name: ct.ch('sturm_dmg_'),
              unit: '%',
            }),
          },
          {
            node: c6Stacks_critDMG_,
          },
          {
            text: stg('duration'),
            value: dm.passive2.duration,
            unit: 's',
          },
        ],
      })),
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
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.fourWind1, {
            name: ct.chg('skill.skillParams.10'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation1.fourWind2, {
            name: ct.chg('skill.skillParams.10'),
            textSuffix: '(2)',
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation1.azure1, {
            name: ct.chg('skill.skillParams.11'),
            textSuffix: '(1)',
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation1.azure2, {
            name: ct.chg('skill.skillParams.11'),
            textSuffix: '(2)',
          }),
        },
      ],
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.dmg, { name: st('dmg') }),
        },
      ],
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      teamBuff: true,
      states: Object.fromEntries(
        absorbableEle.map((ele) => [
          ele,
          {
            value: condC4Swirls[ele],
            path: condC4SwirlPaths[ele],
            name: st(`swirlReaction.${ele}`),
            fields: [],
          },
        ])
      ),
    }),
    ct.fieldsTem('constellation4', {
      teamBuff: true,
      canShow: greaterEq(c4Swirls_anemo_dmg_, 0.1, 1),
      fields: [
        {
          node: c4Swirls_anemo_dmg_,
        },
        ...Object.values(c4Swirls_ele_dmg_).map((node) => ({ node })),
        {
          text: stg('duration'),
          value: dm.constellation4.duration,
          unit: 's',
        },
      ],
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          text: ct.ch('c6Text'),
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
