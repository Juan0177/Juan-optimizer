import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { infoMut } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  c4_sword_dmg_,
  condC4,
  condC4Path,
  condGrimheartConsumed,
  condGrimheartConsumedPath,
  condGrimheartStacks,
  condGrimheartStacksPath,
  condLightfallSword,
  condLightfallSwordPath,
  condTidalIllusion,
  condTidalIllusionPath,
  cryo_enemyRes_,
  data,
  def_,
  dm,
  dmgFormulas,
  key,
  lightfallSwordBonusScaling,
  lightfallSwordStacks,
  nodeC3,
  nodeC5,
  physical_dmg_,
  physical_enemyRes_,
} = characterFormulas.Eula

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
          multi: i === 2 || i === 4 ? 2 : undefined,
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
            name: ct.chg('auto.skillParams.5'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.finalDmg, {
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          text: ct.chg('auto.skillParams.7'),
          value: dm.charged.stamina,
          unit: '/s',
        },
        {
          text: ct.chg('auto.skillParams.8'),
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
          node: infoMut(dmgFormulas.skill.press, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.hold, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.icewhirl, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.8'),
          value: `${dm.skill.pressCd}`,
          unit: 's',
        },
        {
          text: stg('hold.cd'),
          value: `${dm.skill.holdCd}`,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: 2,
        },
      ],
    },
    ct.condTem('skill', {
      value: condGrimheartStacks,
      path: condGrimheartStacksPath,
      name: ct.chg('skill.description.6'),
      states: {
        stack1: {
          name: st('stack', { count: 1 }),
          fields: [
            {
              node: def_,
            },
            {
              text: st('incInterRes'),
            },
            {
              text: ct.chg('skill.skillParams.4'),
              value: dm.skill.grimheartDuration,
              unit: 's',
            },
          ],
        },
        stack2: {
          name: st('stack', { count: 2 }),
          fields: [
            {
              node: def_,
            },
            {
              text: st('incInterRes'),
            },
            {
              text: ct.chg('skill.skillParams.4'),
              value: dm.skill.grimheartDuration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('skill', {
      value: condGrimheartConsumed,
      path: condGrimheartConsumedPath,
      teamBuff: true,
      name: ct.ch('c1C.name'),
      states: {
        on: {
          fields: [
            {
              node: cryo_enemyRes_,
            },
            {
              node: physical_enemyRes_,
            },
            {
              text: stg('duration'),
              value: 7,
              unit: 's',
            },
          ],
        },
      },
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
          node: infoMut(dmgFormulas.burst.lightFallSwordNew, {
            name: ct.ch('burstC.dmg'),
          }),
        },
        {
          text: stg('duration'),
          value: 7,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: `${dm.burst.cd}`,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.5'),
          value: `${dm.burst.enerCost}`,
        },
      ],
    },
    ct.condTem('burst', {
      value: condLightfallSword,
      path: condLightfallSwordPath,
      name: ct.ch('burstC.name'),
      states: {
        ...objKeyMap(lightfallSwordStacks, (i) => ({
          name: st('stack', { count: i }),
          fields: [
            {
              node: infoMut(lightfallSwordBonusScaling, {
                name: ct.ch('burstC.bonusScaling'),
                unit: '%',
                variant: 'physical',
              }),
            },
          ],
        })),
      },
    }),
    ct.condTem('constellation4', {
      value: condC4,
      path: condC4Path,
      name: st('enemyLessPercentHP', { percent: 50 }),
      states: {
        on: {
          fields: [
            {
              node: infoMut(c4_sword_dmg_, { name: ct.ch('c4C.dmgBonus') }),
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          text: ct.ch('burstC.start5'),
        },
        {
          text: ct.ch('burstC.addStacks'),
        },
      ],
    }),
  ]),

  passive1: ct.talentTem('passive1', [
    ct.fieldsTem('passive1', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive1.shatteredLightfallSword, {
            name: ct.ch('passive1'),
          }),
        },
      ],
    }),
  ]),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      value: condTidalIllusion,
      path: condTidalIllusionPath,
      name: ct.ch('c1C.name'),
      states: {
        on: {
          fields: [
            {
              node: physical_dmg_,
            },
            {
              text: stg('duration'),
              value: ct.ch('c1C.durationStack'),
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
