import { objKeyMap, range } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a0_lunarcrystallize_baseDmg_,
  a1Lumi_geo_enemyRes_,
  a4Active_self_eleMas,
  a4Active_teammate_eleMasDisp,
  burstBoostC5,
  c1LumiStacksArrForC6,
  c1LumiStacks_lunarcrystallize_dmgInc,
  c1TeamStacks_lunarcrystallize_dmgInc,
  c2Lumi_critDMG_,
  c2Moondrift_hydroGeo_critDMG_,
  c4Moondrift_active_def_disp,
  c4Moondrift_self_def_,
  c6Gleam_lunarcrystallize_specialDmg_,
  condA1Lumi,
  condA1LumiPath,
  condC1LumiStacks,
  condC1LumiStacksPath,
  condC1TeamStacks,
  condC1TeamStacksPath,
  condC2Moondrift,
  condC2MoondriftPath,
  condC4Moondrift,
  condC4MoondriftPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillBoostC3,
} = characterFormulas.Linnea

const ct = charTemplates(key)

const c1LumiStacksArr = range(1, dm.constellation1.lumiMaxStacksConsume)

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
          node: infoMut(dmgFormulas.charged.aimed, {
            name: ct.chg('auto.skillParams.3'),
          }),
        },
        {
          node: infoMut(dmgFormulas.charged.fullyAimed, {
            name: ct.chg('auto.skillParams.4'),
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
          node: infoMut(dmgFormulas.skill.pummelerDmg, {
            name: ct.chg('skill.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.hammerDmg, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.crushDmg, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.3'),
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
          node: infoMut(dmgFormulas.burst.initialHeal, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          node: infoMut(dmgFormulas.burst.continuousHeal, {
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
    ct.condTem('passive1', {
      value: condA1Lumi,
      path: condA1LumiPath,
      name: ct.ch('a1Cond'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: a1Lumi_geo_enemyRes_,
            },
          ],
        },
      },
    }),
  ]),
  passive2: ct.talentTem('passive2', [
    ct.headerTem('passive2', {
      teamBuff: true,
      fields: [
        {
          node: a4Active_teammate_eleMasDisp,
        },
        {
          node: a4Active_self_eleMas,
        },
      ],
    }),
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
  passive: ct.talentTem('passive', [
    ct.fieldsTem('passive', {
      fields: [
        {
          node: infoMut(dmgFormulas.passive.fullyAimed, {
            name: ct.chg('auto.skillParams.4'),
          }),
        },
      ],
    }),
  ]),
  constellation1: ct.talentTem('constellation1', [
    ct.condTem('constellation1', {
      value: condC1TeamStacks,
      path: condC1TeamStacksPath,
      name: ct.ch('c1TeamCond'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: c1TeamStacks_lunarcrystallize_dmgInc,
            },
            {
              text: st('triggerQuota'),
              value: dm.constellation1.maxStacks,
            },
            {
              text: stg('duration'),
              value: dm.constellation1.duration,
              unit: 's',
            },
          ],
        },
      },
    }),
    ct.condTem('constellation1', {
      value: condC1LumiStacks,
      path: condC1LumiStacksPath,
      name: ct.ch('c1LumiCond'),
      states: (data) =>
        objKeyMap(
          data.get(input.constellation).value >= 6
            ? c1LumiStacksArrForC6
            : c1LumiStacksArr,
          (stack) => ({
            name: st('stack', { count: stack }),
            fields: [
              {
                node: infoMut(c1LumiStacks_lunarcrystallize_dmgInc, {
                  name: ct.ch('lumiDmgInc'),
                }),
              },
              {
                text: st('triggerQuota'),
                value: dm.constellation1.maxStacks,
              },
              {
                text: stg('duration'),
                value: dm.constellation1.duration,
                unit: 's',
              },
            ],
          })
        ),
    }),
  ]),
  constellation2: ct.talentTem('constellation2', [
    ct.condTem('constellation2', {
      value: condC2Moondrift,
      path: condC2MoondriftPath,
      teamBuff: true,
      name: st('elementalReaction.moondriftTrigger'),
      states: {
        on: {
          fields: [
            {
              node: c2Moondrift_hydroGeo_critDMG_,
            },
            {
              node: infoMut(c2Lumi_critDMG_, {
                name: ct.ch('lumiCritDmg_'),
                icon: (
                  <StatIcon
                    statKey="critDMG_"
                    iconProps={{
                      fontSize: 'inherit',
                    }}
                  />
                ),
              }),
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
  constellation3: ct.talentTem('constellation3', [
    { fields: [{ node: skillBoostC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4', [
    ct.condTem('constellation4', {
      value: condC4Moondrift,
      path: condC4MoondriftPath,
      teamBuff: true,
      name: st('elementalReaction.moondriftTrigger'),
      states: {
        on: {
          fields: [
            {
              node: c4Moondrift_active_def_disp,
            },
            {
              node: c4Moondrift_self_def_,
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
    { fields: [{ node: burstBoostC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6', [
    ct.fieldsTem('constellation6', {
      fields: [
        {
          text: ct.ch('c6Text'),
        },
        {
          node: c6Gleam_lunarcrystallize_specialDmg_,
        },
      ],
    }),
  ]),
}
export default new CharacterSheet(sheet, data)
