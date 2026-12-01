import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { absorbableEle } from '@genshin-optimizer/gi/consts'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  tally,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a4Rally_dmg_dispObj,
  burstC3,
  c2StackArr,
  c2StackAtk_,
  c6RallyReaction_atk,
  condA4Rally,
  condA4RallyPath,
  condC2Stack,
  condC2StackPath,
  condC6RallyReaction,
  condC6RallyReactionPath,
  condLockHomework,
  condLockHomeworkPath,
  condLockRallyReaction,
  condLockRallyReactionPath,
  data,
  dm,
  dmgFormulas,
  key,
  lockRallyReaction_selfAtk_,
  lockRallyReaction_teamAtk_disp,
  skillC5,
} = characterFormulas.Prune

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
          node: infoMut(dmgFormulas.skill.ringDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        ...absorbableEle.map((ele) => ({
          node: infoMut(dmgFormulas.skill[`clang${ele}Dmg`], {
            name: ct.chg('skill.skillParams.1'),
          }),
        })),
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
          node: infoMut(dmgFormulas.burst.skillDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.bellDmg, {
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
  ]),

  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      fields: absorbableEle.map((ele) => ({
        node: infoMut(dmgFormulas.passive1[`${ele}Dmg`], { name: st('dmg') }),
      })),
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condA4RallyPath,
      value: condA4Rally,
      teamBuff: true,
      name: ct.ch('a4Cond'),
      states: {
        on: {
          fields: [
            ...Object.values(a4Rally_dmg_dispObj).map((node) => ({ node })),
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
    ct.condTem('lockedPassive', {
      path: condLockRallyReactionPath,
      value: condLockRallyReaction,
      teamBuff: true,
      canShow: greaterEq(
        tally.hexerei,
        2,
        equal(
          condLockHomework,
          'on',
          greaterEq(input.asc, 4, equal(condA4Rally, 'on', 1))
        )
      ),
      name: ct.ch('lockCond'),
      states: {
        nonSwirl: {
          name: ct.ch('nonSwirl'),
          fields: [
            {
              node: lockRallyReaction_selfAtk_,
            },
            {
              text: stg('duration'),
              value: dm.lockedPassive.selfDuration,
              unit: 's',
            },
          ],
        },
        swirl: {
          name: ct.ch('swirl'),
          fields: [
            {
              node: lockRallyReaction_selfAtk_,
            },
            {
              node: lockRallyReaction_teamAtk_disp,
            },
            {
              text: stg('duration'),
              value: dm.lockedPassive.teamDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
  ]),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      path: condC2StackPath,
      value: condC2Stack,
      teamBuff: true,
      name: st('stacks'),
      states: objKeyMap(c2StackArr, (stack) => ({
        name: `${stack}`,
        fields: [
          {
            node: c2StackAtk_,
          },
        ],
      })),
    }),
  ]),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.fieldsTem('constellation4', {
      fields: absorbableEle.map((ele) => ({
        node: infoMut(dmgFormulas.constellation4[`${ele}Dmg`], {
          name: st('dmg'),
        }),
      })),
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      path: condC6RallyReactionPath,
      value: condC6RallyReaction,
      teamBuff: true,
      name: ct.ch('c6Cond'),
      canShow: greaterEq(input.asc, 4, equal(condA4Rally, 'on', 1)),
      states: {
        on: {
          fields: [
            {
              node: c6RallyReaction_atk,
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
}
export default new CharacterSheet(sheet, data)
