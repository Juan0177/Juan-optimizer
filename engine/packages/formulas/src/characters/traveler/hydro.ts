import { objKeyMap } from '@genshin-optimizer/common/util'
import type {
  CharacterKey,
  CharacterSheetKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  type DisplaySub,
  equal,
  greaterEq,
  inferInfoMut,
  input,
  lookup,
  mergeData,
  min,
  naught,
  percent,
  prod,
  subscript,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNode,
  hitEle,
  shieldElement,
  shieldNode,
} from '../dataUtil'

export function hydro(
  key: CharacterSheetKey,
  charKey: CharacterKey,
  dmgForms: { [key: string]: DisplaySub }
) {
  const condCharKey = 'TravelerHydro'

  const skillParam_gen = allStats.char.skillParam[key]
  let s = 0,
    b = 0
  const dm = {
    charged: {
      dmg1: skillParam_gen.auto[5],
      dmg2: skillParam_gen.auto[6],
    },
    skill: {
      dewdropDmg: skillParam_gen.skill[s++],
      surgeDmg: skillParam_gen.skill[s++],
      thornDmg: skillParam_gen.skill[s++],
      thornInterval: skillParam_gen.skill[s++][0],
      hpCost: skillParam_gen.skill[s++][0],
      dmgBonus: skillParam_gen.skill[s++],
      suffusionLimit: skillParam_gen.skill[s++][0],
      cd: skillParam_gen.skill[s++][0],
      holdDuration: skillParam_gen.skill[s++][0],
    },
    burst: {
      dmg: skillParam_gen.burst[b++],
      duration: skillParam_gen.burst[b++][0],
      cd: skillParam_gen.burst[b++][0],
      enerCost: skillParam_gen.burst[b++][0],
    },
    passive1: {
      numDropsPerSec: skillParam_gen.passive1[0][0],
      maxDrops: skillParam_gen.passive1[1][0],
      heal: skillParam_gen.passive1[2][0],
    },
    passive2: {
      surge_dmgInc: skillParam_gen.passive2[0][0],
      maxSurge_dmgInc: skillParam_gen.passive2[1][0],
    },
    lockedPassive: {
      charged_dmgInc: skillParam_gen.lockedPassive![7][0],
      cd: skillParam_gen.lockedPassive![8][0],
      stackCd: skillParam_gen.lockedPassive![9][0],
      hpThresh: skillParam_gen.lockedPassive![10][0],
      heal: skillParam_gen.lockedPassive![11][0],
      hpConsume: skillParam_gen.lockedPassive![12][0],
      charged_dmgIncMore: skillParam_gen.lockedPassive![13][0],
      hpIncDec: skillParam_gen.lockedPassive![14][0],
    },
    constellation1: {
      energyRegen: skillParam_gen.constellation1[0],
    },
    constellation2: {
      movementSpdDec: skillParam_gen.constellation2[0],
      durationInc: skillParam_gen.constellation2[1],
    },
    constellation4: {
      shield_: skillParam_gen.constellation4[0],
      restoreInterval: skillParam_gen.constellation4[1],
      restore_: 0.1,
    },
    constellation6: {
      heal: skillParam_gen.constellation6[0],
    },
  } as const

  const [condSkillSuffusionPath, condSkillSuffusion] = cond(
    condCharKey,
    'suffusion'
  )
  const suffusion_dewdrop_dmgInc = equal(
    condSkillSuffusion,
    'on',
    prod(
      subscript(input.total.skillIndex, dm.skill.dmgBonus, { unit: '%' }),
      input.total.hp
    )
  )

  const suffusion_hpCost = prod(percent(dm.skill.hpCost), input.total.hp)

  const a4HpConsumedPercentArr = [
    dm.skill.hpCost,
    2 * dm.skill.hpCost,
    3 * dm.skill.hpCost,
    4 * dm.skill.hpCost,
    5 * dm.skill.hpCost,
    6 * dm.skill.hpCost,
  ]
  const [condA4HpConsumedPercentPath, condA4HpConsumedPercent] = cond(
    condCharKey,
    'a4HpConsumedPercent'
  )
  const a4HpConsumed = lookup(
    condA4HpConsumedPercent,
    objKeyMap(a4HpConsumedPercentArr, (percentage) =>
      prod(input.total.hp, percent(percentage))
    ),
    naught
  )
  const a4HpConsumed_surge_dmgInc = greaterEq(
    input.asc,
    4,
    min(
      dm.passive2.maxSurge_dmgInc,
      prod(percent(dm.passive2.surge_dmgInc), a4HpConsumed)
    )
  )

  const c4Shield = greaterEq(
    input.constellation,
    4,
    shieldNode('hp', dm.constellation4.shield_, 0)
  )
  const c4HydroShield = greaterEq(
    input.constellation,
    4,
    shieldElement('hydro', c4Shield)
  )

  const [, condLockedPassive] = cond('Traveler', 'lockedPassive')
  const lockedPassive_charged_dmgInc = equal(
    condLockedPassive,
    'on',
    prod(percent(dm.lockedPassive.charged_dmgInc), input.total.atk)
  )
  const [condLockedPassiveHpPath, condLockedPassiveHp] = cond(
    condCharKey,
    'lockedPassiveHp'
  )
  const lockedPassiveHp_charged_dmgInc = equal(
    condLockedPassive,
    'on',
    equal(
      condLockedPassiveHp,
      'on',
      prod(percent(dm.lockedPassive.charged_dmgIncMore), input.total.atk)
    )
  )
  const lockedPassiveData = mergeData([
    inferInfoMut({
      ...hitEle.hydro,
      premod: { charged_dmgInc: lockedPassive_charged_dmgInc },
    }),
    inferInfoMut({
      premod: { charged_dmgInc: lockedPassiveHp_charged_dmgInc },
    }),
  ])

  const dmgFormulas = {
    ...dmgForms,
    skill: {
      surgeDmg: dmgNode('atk', dm.skill.surgeDmg, 'skill', {
        premod: { skill_dmgInc: a4HpConsumed_surge_dmgInc },
      }),
      dewdropDmg: dmgNode('atk', dm.skill.dewdropDmg, 'skill', {
        premod: { skill_dmgInc: suffusion_dewdrop_dmgInc },
      }),
      thornDmg: dmgNode('atk', dm.skill.thornDmg, 'skill', {
        hit: { reaction: constant('') },
      }),
      suffusion_hpCost,
      suffusion_dewdrop_dmgInc,
    },
    burst: {
      dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    },
    passive1: {
      heal: greaterEq(input.asc, 1, healNode('hp', dm.passive1.heal, 0)),
    },
    passive2: {
      a4HpConsumed_surge_dmgInc,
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
      heal: healNode('hp', percent(dm.lockedPassive.heal), 0),
    },
    constellation4: {
      c4Shield,
      c4HydroShield,
    },
  } as const

  const skillC3 = greaterEq(input.constellation, 3, 3)
  const burstC5 = greaterEq(input.constellation, 5, 3)

  const data = dataObjForCharacterSheet(charKey, dmgFormulas, {
    premod: {
      burstBoost: burstC5,
      skillBoost: skillC3,
    },
  })

  return {
    a4HpConsumedPercentArr,
    burstC5,
    condA4HpConsumedPercent,
    condA4HpConsumedPercentPath,
    condCharKey,
    condLockedPassive,
    condLockedPassiveHp,
    condLockedPassiveHpPath,
    condSkillSuffusion,
    condSkillSuffusionPath,
    data,
    dm,
    dmgFormulas,
    lockedPassiveHp_charged_dmgInc,
    lockedPassive_charged_dmgInc,
    skillC3,
  } as const
}
