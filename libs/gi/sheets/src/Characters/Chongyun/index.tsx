import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import { enlightenedTalent } from '../enlightened'
import type { TalentSheet } from '../ICharacterSheet'

const {
  c6AfterCast_critDMG_,
  condAsc4,
  condAsc4Path,
  condC6,
  condC6AfterCast,
  condC6AfterCastPath,
  condC6Path,
  condFieldActive,
  condFieldActivePath,
  condSkill,
  condSkillPath,
  data,
  dm,
  dmgFormulas,
  elementKey,
  en,
  fieldActive_skill_dmg_,
  key,
  nodeAsc1Disp,
  nodeAsc4,
  nodeC3,
  nodeC5,
  nodeC6,
} = characterFormulas.Chongyun

const ct = charTemplates(key, en.isEnlightened)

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
          node: infoMut(dmgFormulas.charged.spinningDmg, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.finalDmg, {
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.6'),
          value: dm.charged.stamina,
          unit: '/s',
        },
        {
          text: ct.chg('auto.skillParams.7'),
          value: dm.charged.duration,
          unit: 's',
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
          node: infoMut(dmgFormulas.skill.dmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.2'),
          value: dm.skill.fieldDuration,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      teamBuff: true,
      value: condSkill,
      path: condSkillPath,
      name: st('activeCharField'),
      states: {
        activeInArea: {
          fields: [
            {
              text: ct.ch('infusion'),
              variant: elementKey,
            },
            {
              text: ct.chg('skill.skillParams.1'),
              value: (data) =>
                data.get(
                  subscript(input.total.skillIndex, dm.skill.infusionDuration)
                ).value,
              unit: 's',
              fixed: 1,
            },
          ],
        },
      },
    }),
    ct.headerTem('passive1', {
      teamBuff: true,
      canShow: equal(condSkill, 'activeInArea', 1),
      fields: [
        {
          node: nodeAsc1Disp,
        },
      ],
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.dmg, {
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
        {
          text: ct.ch('blades'),
          value: (data) => (data.get(input.constellation).value < 6 ? 3 : 4),
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.fieldsTem('passive2', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive2.dmg, {
            name: ct.ch('passive2'),
          }),
        },
      ],
    }),
    ct.condTem('passive2', {
      teamBuff: true,
      value: condAsc4,
      path: condAsc4Path,
      name: ct.ch('asc4Cond'),
      states: {
        hit: {
          fields: [
            {
              node: nodeAsc4,
            },
          ],
        },
      },
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  lockedPassive: enlightenedTalent(ct, key, 'yang', en, [
    ct.fieldsTem('lockedPassive', {
      canShow: greaterEq(input.asc, 4, en.accord),
      fields: [
        { text: st('enlightened.accord') },
        {
          node: infoMut(dmgFormulas.lockedPassive.bladeDmg, {
            name: ct.ch('enlightened.bladeDmg'),
          }),
        },
        {
          text: st('triggerCD'),
          value: dm.lockedPassive.bladeCd,
          unit: 's',
        },
      ],
    }),
    ct.condTem('lockedPassive', {
      path: condFieldActivePath,
      value: condFieldActive,
      canShow: equal(en.isEnlightened, 1, en.grandAccord),
      name: ct.ch('enlightened.fieldActive'),
      states: {
        on: {
          fields: [
            { text: st('enlightened.grandAccordCond') },
            { node: fieldActive_skill_dmg_ },
          ],
        },
      },
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.fieldsTem('constellation1', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.dmg, {
            name: ct.ch('constellation1'),
          }),
        },
      ],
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
  constellation6: ct.talentTem('constellation6', [
    ct.condTem('constellation6', {
      value: condC6,
      path: condC6Path,
      name: ct.ch('constellation6'),
      states: {
        on: {
          fields: [
            {
              node: nodeC6,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation6', {
      value: condC6AfterCast,
      path: condC6AfterCastPath,
      canShow: en.accord,
      name: ct.ch('enlightened.c6AfterCast'),
      states: {
        on: {
          fields: [
            { node: c6AfterCast_critDMG_ },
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
