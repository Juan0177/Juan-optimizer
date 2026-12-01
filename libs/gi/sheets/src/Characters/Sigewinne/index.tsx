import { objKeyMap } from '@genshin-optimizer/common/util'
import { characterFormulas } from '@genshin-optimizer/engine/formulas'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { infoMut, input } from '@genshin-optimizer/gi/wr'
import { st, stg } from '../../SheetUtil'
import { CharacterSheet } from '../CharacterSheet'
import { charTemplates } from '../charTemplates'
import type { TalentSheet } from '../ICharacterSheet'

const {
  a1Bedrest_hydro_dmg_,
  a1Conva_skill_dmgInc,
  a4TeamBondArr,
  a4TeamBond_heal_,
  burstC5,
  c2AfterHit_hydro_enemyRes_,
  c6AfterHeal_burst_critDMG_,
  c6AfterHeal_burst_critRate_,
  condA1Bedrest,
  condA1BedrestPath,
  condA1Conva,
  condA1ConvaPath,
  condA4TeamBond,
  condA4TeamBondPath,
  condC2AfterHit,
  condC2AfterHitPath,
  condC6AfterHeal,
  condC6AfterHealPath,
  condSkillTier,
  condSkillTierPath,
  data,
  dm,
  dmgFormulas,
  key,
  skillC3,
  skillTierArr,
  skillTier_heal_,
  skillTier_skill_dmg_,
} = characterFormulas.Sigewinne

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
        {
          node: infoMut(dmgFormulas.charged.bubble, {
            name: ct.chg('auto.skillParams.5'),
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
          node: infoMut(dmgFormulas.skill.teammateHeal, {
            name: ct.chg('skill.skillParams.1'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.selfHeal, {
            name: ct.chg('skill.skillParams.2'),
          }),
        },
        {
          node: infoMut(dmgFormulas.skill.bladeDmg, {
            name: ct.chg('skill.skillParams.3'),
          }),
        },
        {
          text: ct.chg('skill.skillParams.4'),
          value: dm.skill.bladeInterval,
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
      value: condSkillTier,
      path: condSkillTierPath,
      name: ct.ch('skillTierCond'),
      states: objKeyMap(skillTierArr, (tier) => ({
        name: `${tier}`,
        fields: [
          {
            node: skillTier_skill_dmg_,
          },
          {
            node: infoMut(skillTier_heal_.premod.heal_, {
              name: ct.ch('bubbleHeal_'),
              unit: '%',
              variant: 'heal',
              icon: (
                <StatIcon
                  statKey="heal_"
                  iconProps={{
                    fontSize: 'inherit',
                    color: 'heal',
                  }}
                />
              ),
            }),
          },
        ],
      })),
    }),
    ct.condTem('passive1', {
      value: condA1Bedrest,
      path: condA1BedrestPath,
      name: st('afterUse.skill'),
      states: {
        on: {
          fields: [
            {
              node: a1Bedrest_hydro_dmg_,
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
    ct.condTem('passive1', {
      value: condA1Conva,
      path: condA1ConvaPath,
      name: ct.ch('convaCond'),
      teamBuff: true,
      states: {
        on: {
          fields: [
            {
              node: a1Conva_skill_dmgInc,
            },
            {
              text: st('triggerQuota'),
              value: dm.passive1.triggers,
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
          node: infoMut(dmgFormulas.burst.spoutDmg, {
            name: ct.chg('burst.skillParams.0'),
          }),
        },
        {
          text: stg('duration'),
          value: (data: UIData) =>
            data.get(input.constellation).value >= 4
              ? `${dm.burst.duration}s + ${dm.constellation4.durationInc}s = ${
                  dm.burst.duration + dm.constellation4.durationInc
                }`
              : dm.burst.duration,
          unit: 's',
          fixed: 1,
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
    ct.headerTem('constellation4', {
      fields: [
        {
          text: st('durationInc'),
          value: dm.constellation4.durationInc,
          unit: 's',
        },
      ],
    }),
    ct.condTem('constellation6', {
      value: condC6AfterHeal,
      path: condC6AfterHealPath,
      name: st('afterPerformHeal'),
      states: {
        on: {
          fields: [
            {
              node: c6AfterHeal_burst_critRate_,
            },
            {
              node: c6AfterHeal_burst_critDMG_,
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

  passive1: ct.talentTem('passive1'),
  passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      value: condA4TeamBond,
      path: condA4TeamBondPath,
      name: ct.ch('a4Cond'),
      states: objKeyMap(a4TeamBondArr, (bond) => ({
        name: `${bond}`,
        fields: [
          {
            node: a4TeamBond_heal_,
          },
        ],
      })),
    }),
  ]),
  passive3: ct.talentTem('passive3'),
  constellation1: ct.talentTem('constellation1'),
  constellation2: ct.talentTem('constellation2', [
    ct.fieldsTem('constellation2', {
      fields: [
        {
          node: infoMut(dmgFormulas.constellation2.shield, {
            name: st('dmgAbsorption.none'),
          }),
        },
        {
          node: infoMut(dmgFormulas.constellation2.hydroShield, {
            name: st('dmgAbsorption.hydro'),
          }),
        },
      ],
    }),
    ct.condTem('constellation2', {
      value: condC2AfterHit,
      path: condC2AfterHitPath,
      teamBuff: true,
      name: st('hitOp.skillOrBurst'),
      states: {
        on: {
          fields: [
            {
              node: c2AfterHit_hydro_enemyRes_,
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
    { fields: [{ node: skillC3 }] },
  ]),
  constellation4: ct.talentTem('constellation4'),
  constellation5: ct.talentTem('constellation5', [
    { fields: [{ node: burstC5 }] },
  ]),
  constellation6: ct.talentTem('constellation6'),
}
export default new CharacterSheet(sheet, data)
