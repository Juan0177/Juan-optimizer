import { range } from '@genshin-optimizer/common/util'
import type {
  CharacterKey,
  CharacterSheetKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  type DisplaySub,
  equal,
  greaterEq,
  inferInfoMut,
  infoMut,
  input,
  lookup,
  naught,
  percent,
  prod,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
} from '../dataUtil'

export function dendro(
  key: CharacterSheetKey,
  charKey: CharacterKey,
  dmgForms: { [key: string]: DisplaySub }
) {
  const condCharKey = 'TravelerDendro'

  const skillParam_gen = allStats.char.skillParam[key]
  let s = 0,
    b = 0
  const dm = {
    charged: {
      dmg1: skillParam_gen.auto[5],
      dmg2: skillParam_gen.auto[6],
    },
    skill: {
      dmg: skillParam_gen.skill[s++],
      cd: skillParam_gen.skill[s++][0],
    },
    burst: {
      lampDmg: skillParam_gen.burst[b++],
      explosionDmg: skillParam_gen.burst[b++],
      unknown1: skillParam_gen.burst[b++],
      unknown2: skillParam_gen.burst[b++],
      lampDuration: skillParam_gen.burst[b++][0],
      cd: skillParam_gen.burst[b++][0],
      enerCost: skillParam_gen.burst[b++][0],
    },
    passive1: {
      eleMas: skillParam_gen.passive1[0][0],
      maxStacks: 10,
    },
    passive2: {
      skill_dmgInc: skillParam_gen.passive2[0][0],
      burst_dmgInc: skillParam_gen.passive2[1][0],
    },
    lockedPassive: {
      charged_dmgInc: skillParam_gen.lockedPassive![7][0],
      cd: skillParam_gen.lockedPassive![8][0],
      delay1: skillParam_gen.lockedPassive![9][0],
      dmg: skillParam_gen.lockedPassive![10][0],
      delay2: skillParam_gen.lockedPassive![11][0],
      onehundred: skillParam_gen.lockedPassive![12][0],
    },
    constellation1: {
      energyRegen: 1,
    },
    constellation2: {
      durationInc: skillParam_gen.constellation2[0],
    },
    constellation6: {
      ele_dmg_: skillParam_gen.constellation6[0],
    },
  } as const

  const [condA1StacksPath, condA1Stacks] = cond(condCharKey, 'a1Stacks')
  const a1StacksArr = range(1, dm.passive1.maxStacks)
  const a1_eleMas_disp = greaterEq(
    input.asc,
    1,
    lookup(
      condA1Stacks,
      Object.fromEntries(
        a1StacksArr.map((stack) => [stack, prod(dm.passive1.eleMas, stack)])
      ),
      naught
    ),
    { path: 'eleMas' }
  )
  const a1_eleMas = equal(input.activeCharKey, target.charKey, a1_eleMas_disp)

  const a4_skill_dmg_ = greaterEq(
    input.asc,
    4,
    prod(percent(dm.passive2.skill_dmgInc, { fixed: 2 }), input.total.eleMas),
    { unit: '%' }
  )
  const a4_burst_dmg_ = greaterEq(
    input.asc,
    4,
    prod(percent(dm.passive2.burst_dmgInc), input.total.eleMas),
    { unit: '%' }
  )

  const [condC6BurstEffectPath, condC6BurstEffect] = cond(
    condCharKey,
    'c6BurstEffect'
  )
  const [condC6BurstElePath, condC6BurstEle] = cond(condCharKey, 'c6BurstEle')
  const c6_dendro_dmg_disp = infoMut(
    greaterEq(
      input.constellation,
      6,
      equal(condC6BurstEffect, 'on', percent(dm.constellation6.ele_dmg_))
    ),
    { path: 'dendro_dmg_', isTeamBuff: true }
  )
  const c6_dendro_dmg_ = equal(
    input.activeCharKey,
    target.charKey,
    c6_dendro_dmg_disp
  )
  const c6_ele_dmg_disp = Object.fromEntries(
    ['hydro', 'pyro', 'electro'].map((ele) => [
      ele,
      greaterEq(
        input.constellation,
        6,
        equal(
          condC6BurstEffect,
          'on',
          equal(condC6BurstEle, ele, percent(dm.constellation6.ele_dmg_))
        )
      ),
    ])
  )
  const c6_ele_dmg_ = Object.fromEntries(
    Object.entries(c6_ele_dmg_disp).map(([ele, node]) => [
      `${ele}_dmg_`,
      equal(input.activeCharKey, target.charKey, node),
    ])
  )

  const [, condLockedPassive] = cond('Traveler', 'lockedPassive')
  const lockedPassive_charged_dmgInc = equal(
    condLockedPassive,
    'on',
    prod(percent(dm.lockedPassive.charged_dmgInc), input.total.atk)
  )
  const lockedPassiveData = inferInfoMut({
    ...hitEle.dendro,
    premod: { charged_dmgInc: lockedPassive_charged_dmgInc },
  })

  const dmgFormulas = {
    ...dmgForms,
    skill: {
      dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    },
    burst: {
      lampDmg: dmgNode('atk', dm.burst.lampDmg, 'burst'),
      explosionDmg: dmgNode('atk', dm.burst.explosionDmg, 'burst'),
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
      vinecoreDmg: equal(
        condLockedPassive,
        'on',
        customDmgNode(
          prod(percent(dm.lockedPassive.dmg), input.total.atk),
          'charged',
          lockedPassiveData
        )
      ),
    },
  } as const

  const skillC3 = greaterEq(input.constellation, 3, 3)
  const burstC5 = greaterEq(input.constellation, 5, 3)

  const data = dataObjForCharacterSheet(charKey, dmgFormulas, {
    premod: {
      burstBoost: burstC5,
      skillBoost: skillC3,
      skill_dmg_: a4_skill_dmg_,
      burst_dmg_: a4_burst_dmg_,
    },
    teamBuff: {
      premod: {
        eleMas: a1_eleMas,
        dendro_dmg_: c6_dendro_dmg_,
        ...c6_ele_dmg_,
      },
    },
  })

  return {
    a1StacksArr,
    a1_eleMas_disp,
    a4_burst_dmg_,
    a4_skill_dmg_,
    burstC5,
    c6_dendro_dmg_disp,
    c6_ele_dmg_disp,
    condA1Stacks,
    condA1StacksPath,
    condC6BurstEffect,
    condC6BurstEffectPath,
    condC6BurstEle,
    condC6BurstElePath,
    condLockedPassive,
    data,
    dm,
    dmgFormulas,
    lockedPassive_charged_dmgInc,
    skillC3,
  } as const
}
