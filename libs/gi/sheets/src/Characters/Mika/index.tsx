import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { equal, infoMut, input, target } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1DetectorStacks_physical_dmg_disp,
  burstC3,
  c6InSoulwind_physical_critDMG_disp,
  condA1DetectorStacks,
  condA1DetectorStacksPath,
  condC6Crit,
  condC6CritPath,
  condInSoulwind,
  condInSoulwindPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC5,
  skillInSoulwind_atkSPD_disp,
} = characterFormulas.Mika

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
          multi: i === 3 ? 2 : undefined,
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
          node: infoMut(dmgFormulas.skill.arrowDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.flareDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.shardDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.soulwindDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.skill.cd,
          unit: 's',
        },
      ],
    },
    ct.condTem('skill', {
      path: condInSoulwindPath,
      value: condInSoulwind,
      teamBuff: true,
      name: ct.ch('inSoulwind'),
      states: {
        on: {
          fields: [
            {
              node: skillInSoulwind_atkSPD_disp,
            },
          ],
        },
      },
    }),
    ct.condTem('passive1', {
      path: condA1DetectorStacksPath,
      value: condA1DetectorStacks,
      teamBuff: true,
      canShow: equal(condInSoulwind, 'on', 1),
      name: ct.ch('numDetectorStacks'),
      states: (data) => {
        const isC6 = data.get(input.constellation).value === 6
        const isA4 = data.get(input.asc).value >= 4
        const maxStacks =
          dm.passive1.maxStacks + (isA4 ? 1 : 0) + (isC6 ? 1 : 0)
        return objKeyMap(range(1, maxStacks), (stack) => ({
          name: st('stack', { count: stack }),
          fields: [
            {
              node: a1DetectorStacks_physical_dmg_disp,
            },
          ],
        }))
      },
    }),
    ct.condTem('constellation6', {
      teamBuff: true,
      canShow: equal(condInSoulwind, 'on', 1),
      path: condC6CritPath,
      value: condC6Crit,
      name: ct.ch('inSoulwind'),
      states: {
        on: {
          fields: [
            {
              node: c6InSoulwind_physical_critDMG_disp,
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation6', {
      fields: [
        {
          text: ct.ch('incDetectorStacks'),
          value: dm.constellation6.extraStacks,
        },
      ],
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.castHeal, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.plumeHeal, {
            name: ct.chg('burst.skillParams.1'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: (data: UIData) =>
            data.get(input.constellation).value >= 1 &&
            data.get(condInSoulwind).value === 'on' &&
            data.get(input.activeCharKey).value ===
              data.get(target.charKey).value
              ? `${dm.burst.plumeInterval}s - ${
                  data.get(skillInSoulwind_atkSPD_disp).value * 100
                }% = ${(
                  dm.burst.plumeInterval *
                    (1 - data.get(skillInSoulwind_atkSPD_disp).value)
                ).toFixed(2)}`
              : dm.burst.plumeInterval,
          unit: 's',
          fixed: 1,
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.plumeDuration,
          unit: 's',
        },
        {
          text: stg('cd'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: stg('energyCost'),
          value: dm.burst.energyCost,
        },
      ],
    },
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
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
