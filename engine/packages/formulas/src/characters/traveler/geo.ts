import type {
  CharacterKey,
  CharacterSheetKey,
  ElementKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  type DisplaySub,
  equal,
  greaterEq,
  inferInfoMut,
  infoMut,
  input,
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

export function geo(
  key: CharacterSheetKey,
  charKey: CharacterKey,
  dmgForms: { [key: string]: DisplaySub }
) {
  const elementKey: ElementKey = 'geo'
  const condCharKey = 'TravelerGeo'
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
      duration: skillParam_gen.skill[s++][0],
      cd: skillParam_gen.skill[s++][0],
    },
    burst: {
      dmg: skillParam_gen.burst[b++],
      numShockwaves: 4,
      duration: skillParam_gen.burst[b++][0],
      cd: skillParam_gen.burst[b++][0],
      enerCost: skillParam_gen.burst[b++][0],
    },
    passive1: {
      skill_cdRed: 2,
    },
    passive2: {
      geoDmg: percent(0.6),
    },
    lockedPassive: {
      charged_dmgInc: skillParam_gen.lockedPassive![7][0],
      cd: skillParam_gen.lockedPassive![8][0],
      shield_: skillParam_gen.lockedPassive![9][0],
      duration: skillParam_gen.lockedPassive![10][0],
      one: skillParam_gen.lockedPassive![11][0],
    },
    constellation1: {
      critRate_: percent(0.1),
    },
    constellation4: {
      energyRestore: 5,
      maxTriggers: 5,
    },
    constellation6: {
      burstDuration: 5,
      skillDuration: 10,
    },
  } as const

  const [condC1BurstAreaPath, condC1BurstArea] = cond(
    condCharKey,
    `${elementKey}C1BurstArea`
  )
  const c1BurstArea_critRate_Disp = infoMut(
    greaterEq(
      input.constellation,
      1,
      equal(condC1BurstArea, 'on', dm.constellation1.critRate_)
    ),
    { path: 'critRate_' }
  )
  const c1BurstArea_critRate_ = equal(
    input.activeCharKey,
    target.charKey,
    c1BurstArea_critRate_Disp
  )

  const [, condLockedPassive] = cond('Traveler', 'lockedPassive')
  const lockedPassive_charged_dmgInc = equal(
    condLockedPassive,
    'on',
    prod(percent(dm.lockedPassive.charged_dmgInc), input.total.atk)
  )
  const lockedPassiveData = inferInfoMut({
    ...hitEle.geo,
    premod: { charged_dmgInc: lockedPassive_charged_dmgInc },
  })
  const [condLockedPassiveHitPath, condLockedPassiveHit] = cond(
    condCharKey,
    'lockedPassiveHit'
  )
  const lockedPassiveHit_shield_ = equal(
    condLockedPassive,
    'on',
    equal(condLockedPassiveHit, 'on', dm.lockedPassive.shield_)
  )

  const dmgFormulas = {
    ...dmgForms,
    skill: {
      dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    },
    burst: {
      dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
    },
    passive2: {
      dmg: greaterEq(
        input.asc,
        4,
        customDmgNode(prod(input.total.atk, dm.passive2.geoDmg), 'elemental', {
          hit: { ele: constant('geo') },
        })
      ),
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
    constellation2: {
      dmg: greaterEq(
        input.constellation,
        2,
        dmgNode('atk', dm.skill.dmg, 'skill')
      ),
    },
  } as const

  const burstC3 = greaterEq(input.constellation, 3, 3)
  const skillC5 = greaterEq(input.constellation, 5, 3)

  const data = dataObjForCharacterSheet(charKey, dmgFormulas, {
    premod: {
      skillBoost: skillC5,
      burstBoost: burstC3,
    },
    teamBuff: {
      premod: {
        critRate_: c1BurstArea_critRate_,
        shield_: lockedPassiveHit_shield_,
      },
    },
  })
  infoMut(dmgFormulas.burst.dmg, { multi: dm.burst.numShockwaves })
  return {
    burstC3,
    c1BurstArea_critRate_Disp,
    condC1BurstArea,
    condC1BurstAreaPath,
    condCharKey,
    condLockedPassive,
    condLockedPassiveHit,
    condLockedPassiveHitPath,
    data,
    dm,
    dmgFormulas,
    lockedPassiveHit_shield_,
    lockedPassive_charged_dmgInc,
    skillC5,
  } as const
}
