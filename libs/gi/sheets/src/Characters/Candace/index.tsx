import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  a4_normalEle_dmg_,
  burstC3,
  c2_hp_,
  condAfterBurst,
  condAfterBurstPath,
  condC2AfterSkillHit,
  condC2AfterSkillHitPath,
  data,
  dm,
  dmgFormulas,
  key,
  normalEle_dmg_,
  skillC5,
} = characterFormulas.Candace

const ct = charTemplates(key)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      text: ct.chg('auto.fields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i + (i < 3 ? 0 : -1)}`),
          textSuffix: i === 2 || i === 3 ? `(${i - 1})` : '',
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
          node: infoMut(dmgFormulas.skill.shield, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.hydroShield, {
            name: st('dmgAbsorption.hydro'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.basicDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.chargedDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
          value: dm.skill.pressCd,
          unit: 's',
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: (data) =>
            data.get(input.constellation).value >= 4
              ? dm.skill.pressCd
              : dm.skill.holdCd,
          unit: 's',
        },
      ],
    },
    ct.condTem('constellation2', {
      // Personal conditional
      path: condC2AfterSkillHitPath,
      value: condC2AfterSkillHit,
      name: st('hitOp.skill'),
      states: {
        on: {
          fields: [
            {
              node: c2_hp_,
            },
            {
              text: stg('duration'),
              value: dm.constellation2.duration,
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
          node: infoMut(dmgFormulas.burst.skillDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.waveDmg, {
            name: ct.chg('burst.skillParams.3'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: dm.burst.num_waves,
        },
        {
          text: stg('cd'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: stg('energyCost'),
          value: dm.burst.cost,
        },
      ],
    },
    ct.condTem('burst', {
      path: condAfterBurstPath,
      value: condAfterBurst,
      teamBuff: true,
      name: st('afterUse.burst'),
      states: {
        on: {
          fields: [
            {
              node: normalEle_dmg_,
            },
            {
              text: ct.ch('hydroInfusion'),
            },
            {
              text: stg('duration'),
              value: (data) =>
                data.get(input.constellation).value >= 1
                  ? `${dm.burst.duration}s + ${
                      dm.constellation1.durationInc
                    }s = ${dm.burst.duration + dm.constellation1.durationInc}`
                  : dm.burst.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.headerTem('passive2', {
      teamBuff: true,
      canShow: equal(condAfterBurst, 'on', 1),
      fields: [
        {
          node: a4_normalEle_dmg_,
        },
      ],
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation6.dmg, {
            name: ct.chg('burst.skillParams.3'),
          }),
        },
      ],
    }),
    ct.condTem('constellation2', {
      // Team conditional
      path: condC2AfterSkillHitPath,
      value: condC2AfterSkillHit,
      name: st('hitOp.skill'),
      teamBuff: true,
      canShow: unequal(
        input.activeCharKey,
        key,
        greaterEq(input.asc, 4, equal(condAfterBurst, 'on', 1))
      ),
      states: {
        on: {
          fields: [
            {
              node: c2_hp_,
            },
            {
              text: stg('duration'),
              value: dm.constellation2.duration,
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
    { fields: [{ node: burstC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: skillC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
