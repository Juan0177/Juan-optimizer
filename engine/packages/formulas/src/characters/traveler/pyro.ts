import type {
  CharacterKey,
  CharacterSheetKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  type DisplaySub,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  inferInfoMut,
  input,
  percent,
  prod,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, hitEle } from '../dataUtil'

export function pyro(
  key: CharacterSheetKey,
  charKey: CharacterKey,
  dmgForms: { [key: string]: DisplaySub }
) {
  const condCharKey = 'TravelerPyro'

  const skillParam_gen = allStats.char.skillParam[key]
  let s = 0,
    b = 0
  const dm = {
    charged: {
      dmg1: skillParam_gen.auto[5],
      dmg2: skillParam_gen.auto[6],
    },
    skill: {
      blazingDmg: skillParam_gen.skill[s++],
      scorchingInstantDmg: skillParam_gen.skill[s++],
      scorchingDmg: skillParam_gen.skill[s++],
      nsLimit: skillParam_gen.skill[s++][0],
      cd: skillParam_gen.skill[s++][0],
    },
    burst: {
      dmg: skillParam_gen.burst[b++],
      cd: skillParam_gen.burst[b++][0],
      enerCost: skillParam_gen.burst[b++][0],
    },
    lockedPassive: {
      charged_dmgInc: skillParam_gen.lockedPassive![7][0],
      cd: skillParam_gen.lockedPassive![8][0],
    },
    constellation1: {
      dmg_: 0.06, // skillParam_gen.constellation1[0],
      ns_dmg_: 0.09, // skillParam_gen.constellation1[1],
    },
    constellation4: {
      pyro_dmg_: 0.2, //skillParam_gen.constellation4[0],
      duration: 9, //skillParam_gen.constellation4[1],
    },
    constellation6: {
      crit_dmg_: 0.4, //skillParam_gen.constellation6[0],
    },
  } as const

  const [condC1SkillActivePath, condC1SkillActive] = cond(
    condCharKey,
    'c1SkillActive'
  )
  const [condC1NsPath, condC1Ns] = cond(condCharKey, 'c1Ns')
  const c1SkillActive_all_dmg_disp = greaterEq(
    input.constellation,
    1,
    equal(condC1SkillActive, 'on', dm.constellation1.dmg_),
    { path: 'all_dmg_', isTeamBuff: true }
  )
  const c1Ns_all_dmg_disp = greaterEq(
    input.constellation,
    1,
    equal(
      condC1SkillActive,
      'on',
      equal(condC1Ns, 'on', dm.constellation1.ns_dmg_)
    ),
    { path: 'all_dmg_', isTeamBuff: true }
  )
  const c1SkillActive_all_dmg_ = equal(
    input.activeCharKey,
    target.charKey,
    c1SkillActive_all_dmg_disp
  )
  const c1Ns_all_dmg_ = equal(
    input.activeCharKey,
    target.charKey,
    c1Ns_all_dmg_disp
  )

  const [condC4AfterBurstPath, condC4AfterBurst] = cond(
    condCharKey,
    'c4AfterBurst'
  )
  const c4AfterBurst_pyro_dmg_ = greaterEq(
    input.constellation,
    4,
    equal(condC4AfterBurst, 'on', dm.constellation4.pyro_dmg_)
  )

  const [condC6InNsPath, condC6InNs] = cond(condCharKey, 'c6InNs')
  const c6InNs_infusion = greaterEqStr(
    input.constellation,
    6,
    equalStr(condC6InNs, 'on', constant('pyro'))
  )
  const c6InNs_normal_critDMG_ = greaterEq(
    input.constellation,
    6,
    equal(condC6InNs, 'on', dm.constellation6.crit_dmg_)
  )
  const c6InNs_charged_critDMG_ = { ...c6InNs_normal_critDMG_ }
  const c6InNs_plunging_critDMG_ = { ...c6InNs_normal_critDMG_ }

  const [, condLockedPassive] = cond('Traveler', 'lockedPassive')
  const lockedPassive_charged_dmgInc = equal(
    condLockedPassive,
    'on',
    prod(percent(dm.lockedPassive.charged_dmgInc), input.total.atk)
  )
  const lockedPassiveData = inferInfoMut({
    ...hitEle.pyro,
    premod: { charged_dmgInc: lockedPassive_charged_dmgInc },
  })

  const dmgFormulas = {
    ...dmgForms,
    skill: {
      blazingDmg: dmgNode('atk', dm.skill.blazingDmg, 'skill'),
      scorchingInstantDmg: dmgNode(
        'atk',
        dm.skill.scorchingInstantDmg,
        'skill'
      ),
      scorchingDmg: dmgNode('atk', dm.skill.scorchingDmg, 'skill'),
    },
    burst: {
      dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    },
    lockedPassive: {
      dmg1: equal(
        condLockedPassive,
        'on',
        dmgNode('atk', dm.charged.dmg1, 'charged', lockedPassiveData)
      ),
      dmg2: equal(
        condLockedPassive,
        'on',
        dmgNode('atk', dm.charged.dmg2, 'charged', lockedPassiveData)
      ),
    },
  } as const

  const skillC3 = greaterEq(input.constellation, 3, 3)
  const burstC5 = greaterEq(input.constellation, 5, 3)

  const data = dataObjForCharacterSheet(charKey, dmgFormulas, {
    premod: {
      burstBoost: burstC5,
      skillBoost: skillC3,
      pyro_dmg_: c4AfterBurst_pyro_dmg_,
      normal_critDMG_: c6InNs_normal_critDMG_,
      charged_critDMG_: c6InNs_charged_critDMG_,
      plunging_critDMG_: c6InNs_plunging_critDMG_,
    },
    infusion: {
      nonOverridableSelf: c6InNs_infusion,
    },
    teamBuff: {
      premod: {
        all_dmg_: sum(c1SkillActive_all_dmg_, c1Ns_all_dmg_),
      },
    },
  })

  return {
    burstC5,
    c1Ns_all_dmg_disp,
    c1SkillActive_all_dmg_disp,
    c4AfterBurst_pyro_dmg_,
    c6InNs_charged_critDMG_,
    c6InNs_normal_critDMG_,
    c6InNs_plunging_critDMG_,
    condC1Ns,
    condC1NsPath,
    condC1SkillActive,
    condC1SkillActivePath,
    condC4AfterBurst,
    condC4AfterBurstPath,
    condC6InNs,
    condC6InNsPath,
    condCharKey,
    condLockedPassive,
    data,
    dm,
    dmgFormulas,
    lockedPassive_charged_dmgInc,
    skillC3,
  } as const
}
