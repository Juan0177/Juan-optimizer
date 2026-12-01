import { ColorText } from '@genshin-optimizer/common/ui'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { absorbableEle } from '@genshin-optimizer/gi/consts'
import {
  equal,
  greaterEq,
  infoMut,
  input,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet.d'

const {
  c2Hit_anemo_enemyRes_,
  c2Hit_phys_enemyRes__,
  c4_anemo_dmg_,
  c6_anemo_enemyRes_,
  c6_ele_enemyRes_arr,
  condBurstAbsorption,
  condBurstAbsorptionPath,
  condC2,
  condC2Path,
  condC4,
  condC4Path,
  condC6,
  condC6Path,
  condLockBurstSwirl,
  condLockBurstSwirlPath,
  condLockC4SkillBurst,
  condLockC4SkillBurstPath,
  condLockHomework,
  condLockHomeworkPath,
  data,
  dm,
  dmgFormulas,
  key,
  lockBurstSwirl_all_dmg_disp,
  lockBurstSwirl_burst_mult_,
  lockC4SkillBurst_anemo_dmg_activeDisp,
  lockC4SkillBurst_anemo_dmg_self,
  lockC6_critDMG_,
  lockHomework_hexerei,
  nodeC3,
  nodeC5,
  p3_staminaGlidingDec_,
} = characterFormulas.Venti

const ct = charTemplates(key, lockHomework_hexerei)

const sheet: TalentSheet = {
  auto: ct.talentTem('auto', [
    {
      canShow: unequal(condLockHomework, 'on', 1),
      text: ct.chg('auto.fields.normal'),
    },
    {
      canShow: lockHomework_hexerei,
      text: ct.chg('auto.upgradedFields.normal'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[i], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 0 || i === 3 ? 2 : undefined,
        }),
      })),
    },
    {
      canShow: unequal(condLockHomework, 'on', 1),
      text: ct.chg('auto.fields.charged'),
    },
    {
      canShow: lockHomework_hexerei,
      text: ct.chg('auto.upgradedFields.charged'),
    },
    {
      fields: [
        {
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.6'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.fully, {
            name: ct.chg('auto.skillParams.7'),
          }),
        },
      ],
    },
    ct.headerTem('constellation1', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation1.aimed, {
            name: ct.ch('addAimed'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation1.fully, {
            name: ct.ch('addFullAimed'),
          }),
        },
        ...dm.normal.hitArr.map((_, i) => ({
          node: infoMut(dmgFormulas.constellation1[`hex${i}`], {
            name: ct.chg(`auto.skillParams.${i}`),
            multi: i === 0 || i === 3 ? 2 * 2 : 2,
          }),
        })),
      ],
    }),
    {
      canShow: unequal(condLockHomework, 'on', 1),
      text: ct.chg('auto.fields.plunging'),
    },
    {
      canShow: lockHomework_hexerei,
      text: ct.chg('auto.upgradedFields.plunging'),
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
    {
      canShow: lockHomework_hexerei,
      text: ct.chg('auto.upgradedFields.hexerei'),
    },
    {
      fields: dm.normal.hitArr.map((_, i) => ({
        node: infoMut(dmgFormulas.normal[`hex${i}`], {
          name: ct.chg(`auto.skillParams.${i}`),
          multi: i === 0 || i === 3 ? 2 : undefined,
        }),
      })),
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
          text: ct.chg('skill.skillParams.1'),
          value: dm.skill.pressCD,
          unit: 's',
        },
        {
          node: infoMut(dmgFormulas.skill.hold, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: stg('hold.cd'),
          value: dm.skill.holdCD,
          unit: 's',
        },
      ],
    },
    ct.headerTem('passive1', {
      fields: [
        {
          text: ct.ch('upcurrentDuration'),
          value: dm.passive1.duration,
          unit: 's',
        },
      ],
    }),
    ct.condTem('constellation2', {
      value: condC2,
      path: condC2Path,
      teamBuff: true,
      name: ct.chg('constellation2.name'),
      states: {
        hit: {
          name: ct.ch('c2.hit'),
          fields: [
            {
              node: c2Hit_anemo_enemyRes_,
            },
            {
              node: c2Hit_phys_enemyRes__,
            },
            {
              text: stg('duration'),
              value: dm.constellation2.duration,
              unit: 's',
            },
          ],
        },
        launched: {
          name: ct.ch('c2.launched'),
          fields: [
            {
              node: c2Hit_anemo_enemyRes_,
            },
            {
              node: c2Hit_phys_enemyRes__,
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation2', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.dmg, { name: st('dmg') }),
        },
      ],
    }),
  ]),

  burst: ct.talentTem('burst', [
    {
      fields: [
        {
          node: infoMut(dmgFormulas.burst.base, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: ct.chg('burst.skillParams.2'),
          value: dm.burst.duration,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.3'),
          value: dm.burst.cd,
          unit: 's',
        },
        {
          text: ct.chg('burst.skillParams.4'),
          value: dm.burst.enerCost,
        },
      ],
    },
    ct.condTem('burst', {
      value: condBurstAbsorption,
      path: condBurstAbsorptionPath,
      name: st('eleAbsor'),
      states: Object.fromEntries(
        absorbableEle.map((eleKey) => [
          eleKey,
          {
            name: (
              <ColorText color={eleKey}>{stg(`element.${eleKey}`)}</ColorText>
            ),
            fields: [
              {
                node: infoMut(dmgFormulas.burst.absorb, {
                  name: ct.chg('burst.skillParams.1'),
                  multi: dm.burst.absorbTicks,
                }),
              },
            ],
          },
        ])
      ),
    }),
    ct.headerTem('passive2', {
      fields: [
        {
          text: ct.ch('regenEner'),
        },
        {
          text: ct.ch('q'),
        },
      ],
    }),
    ct.condTem('constellation6', {
      // C6 Anemo
      value: condC6,
      path: condC6Path,
      teamBuff: true,
      name: ct.ch('c6'),
      states: {
        takeDmg: {
          fields: [
            {
              node: c6_anemo_enemyRes_,
            },
            {
              node: lockC6_critDMG_,
            },
          ],
        },
      },
    }),
    ct.headerTem('constellation6', {
      // C6 elemental self-display
      fields: absorbableEle.map((eleKey) => ({
        node: c6_ele_enemyRes_arr[`${eleKey}_enemyRes_`],
      })),
      canShow: unequal(
        condBurstAbsorption,
        undefined,
        equal(condC6, 'takeDmg', equal(target.charKey, key, 1))
      ),
    }),
    ct.condTem('constellation6', {
      // C6 elemental team-display
      value: condBurstAbsorption,
      path: condBurstAbsorptionPath,
      name: st('eleAbsor'),
      teamBuff: true,
      canShow: equal(condC6, 'takeDmg', unequal(input.activeCharKey, key, 1)),
      states: Object.fromEntries(
        absorbableEle.map((eleKey) => [
          eleKey,
          {
            name: (
              <ColorText color={eleKey}>{stg(`element.${eleKey}`)}</ColorText>
            ),
            fields: [
              {
                node: c6_ele_enemyRes_arr[`${eleKey}_enemyRes_`],
              },
            ],
          },
        ])
      ),
    }),
  ]),

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2'),
  passive3: ct.talentTem('passive3', [
    { fields: [{ node: p3_staminaGlidingDec_ }] },
  ]),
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
      path: condLockBurstSwirlPath,
      value: condLockBurstSwirl,
      teamBuff: true,
      canShow: greaterEq(tally.hexerei, 2, lockHomework_hexerei),
      name: ct.ch('lockCond'),
      states: {
        on: {
          fields: [
            {
              node: lockBurstSwirl_all_dmg_disp,
            },
            {
              node: infoMut(lockBurstSwirl_burst_mult_, {
                name: ct.ch('stormeye_mult_'),
              }),
            },
          ],
        },
      },
    }),
  ]),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2'),
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: nodeC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      value: condC4,
      path: condC4Path,
      name: st('getElementalOrbParticle'),
      canShow: unequal(condLockHomework, 'on', 1),
      states: {
        pickup: {
          fields: [
            {
              node: c4_anemo_dmg_,
            },
          ],
        },
      },
    }),
    ct.condTem('constellation4', {
      value: condLockC4SkillBurst,
      path: condLockC4SkillBurstPath,
      teamBuff: true,
      canShow: lockHomework_hexerei,
      name: st('afterUse.skillOrBurst'),
      states: {
        on: {
          fields: [
            {
              node: lockC4SkillBurst_anemo_dmg_self,
            },
            {
              node: lockC4SkillBurst_anemo_dmg_activeDisp,
            },
          ],
        },
      },
    }),
  ]),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: nodeC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}

export default new CharacterSheet(sheet, data)
