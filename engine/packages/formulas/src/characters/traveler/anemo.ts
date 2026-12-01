import { objKeyMap, objKeyValMap } from '@genshin-optimizer/common/util'
import {
  absorbableEle,
  type CharacterKey,
  type CharacterSheetKey,
  type ElementKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  type Data,
  type DisplaySub,
  equal,
  greaterEq,
  inferInfoMut,
  infoMut,
  input,
  percent,
  prod,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import {
  customDmgNode,
  customHealNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
} from '../dataUtil'

export function anemo(
  key: CharacterSheetKey,
  charKey: CharacterKey,
  dmgForms: { [key: string]: DisplaySub }
) {
  const elementKey: ElementKey = 'anemo'
  const condCharKey = 'TravelerAnemo'

  const skillParam_gen = allStats.char.skillParam[key]
  let s = 0,
    b = 0
  const dm = {
    charged: {
      dmg1: skillParam_gen.auto[5],
      dmg2: skillParam_gen.auto[6],
    },
    skill: {
      initial_dmg: skillParam_gen.skill[s++],
      initial_max: skillParam_gen.skill[s++],
      ele_dmg: 0.25,
      storm_dmg: skillParam_gen.skill[s++],
      storm_max: skillParam_gen.skill[s++],
      cd: skillParam_gen.skill[s++][0],
      maxCd: skillParam_gen.skill[s++][0],
    },
    burst: {
      dmg: skillParam_gen.burst[b++],
      absorbDmg: skillParam_gen.burst[b++],
      duration: skillParam_gen.burst[b++][0],
      cd: skillParam_gen.burst[b++][0],
      enerCost: skillParam_gen.burst[b++][0],
    },
    passive1: {
      dmg: 0.6,
    },
    passive2: {
      heal_: 0.02,
    },
    lockedPassive: {
      charged_dmgInc: skillParam_gen.lockedPassive![7][0],
      cd: skillParam_gen.lockedPassive![8][0],
      dmg: skillParam_gen.lockedPassive![9][0],
    },
    constellation2: {
      enerRech_: 0.16,
    },
    constellation6: {
      enemyRes_: -0.2,
    },
  } as const

  const [condSkillAbsorptionPath, condSkillAbsorption] = cond(
    condCharKey,
    'skillAbsorption'
  )

  const [condBurstAbsorptionPath, condBurstAbsorption] = cond(
    condCharKey,
    `${elementKey}BurstAbsorption`
  )

  const nodeC2 = greaterEq(input.constellation, 2, dm.constellation2.enerRech_)

  const [condC6Path, condC6] = cond(condCharKey, `${elementKey}C6Hit`)
  const nodeC6 = infoMut(
    greaterEq(
      input.constellation,
      6,
      equal(condC6, 'on', dm.constellation6.enemyRes_)
    ),
    { path: 'anemo_enemyRes_' }
  )
  const nodesC6 = objKeyValMap(absorbableEle, (ele) => [
    `${ele}_enemyRes_`,
    greaterEq(
      input.constellation,
      6,
      equal(
        condC6,
        'on',
        equal(condBurstAbsorption, ele, dm.constellation6.enemyRes_)
      )
    ),
  ])

  const absorptionData: Data = { hit: { ele: condSkillAbsorption } }

  const [, condLockedPassive] = cond('Traveler', 'lockedPassive')
  const lockedPassive_charged_dmgInc = equal(
    condLockedPassive,
    'on',
    prod(percent(dm.lockedPassive.charged_dmgInc), input.total.atk)
  )
  const lockedPassiveData = inferInfoMut({
    ...hitEle.anemo,
    premod: { charged_dmgInc: lockedPassive_charged_dmgInc },
  })

  const dmgFormulas = {
    ...dmgForms,
    skill: {
      initial_dmg: dmgNode('atk', dm.skill.initial_dmg, 'skill'),
      initial_max: dmgNode('atk', dm.skill.initial_max, 'skill'),
      initial_ele_dmg: unequal(
        condSkillAbsorption,
        undefined,
        dmgNode(
          'atk',
          dm.skill.initial_dmg,
          'skill',
          absorptionData,
          constant(dm.skill.ele_dmg, { unit: '%' })
        )
      ),
      max_ele_dmg: unequal(
        condSkillAbsorption,
        undefined,
        dmgNode(
          'atk',
          dm.skill.initial_max,
          'skill',
          absorptionData,
          constant(dm.skill.ele_dmg, { unit: '%' })
        )
      ),
      storm_dmg: dmgNode('atk', dm.skill.storm_dmg, 'skill'),
      storm_max: dmgNode('atk', dm.skill.storm_max, 'skill'),
      storm_ele_dmg: unequal(
        condSkillAbsorption,
        undefined,
        dmgNode(
          'atk',
          dm.skill.storm_dmg,
          'skill',
          absorptionData,
          constant(dm.skill.ele_dmg, { unit: '%' })
        )
      ),
      storm_ele_max: unequal(
        condSkillAbsorption,
        undefined,
        dmgNode(
          'atk',
          dm.skill.storm_max,
          'skill',
          absorptionData,
          constant(dm.skill.ele_dmg, { unit: '%' })
        )
      ),
    },
    burst: {
      dmg: dmgNode('atk', dm.burst.dmg, 'burst'),
      absorb: unequal(
        condBurstAbsorption,
        undefined,
        dmgNode('atk', dm.burst.absorbDmg, 'burst', {
          hit: { ele: condBurstAbsorption },
        })
      ),
    },
    passive1: {
      dmg: greaterEq(
        input.asc,
        1,
        customDmgNode(prod(input.total.atk, dm.passive1.dmg), 'elemental', {
          hit: { ele: constant(elementKey) },
        })
      ),
    },
    passive2: {
      heal: greaterEq(
        input.asc,
        2,
        customHealNode(prod(percent(dm.passive2.heal_), input.total.hp))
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
      ...objKeyMap(absorbableEle, (ele) =>
        equal(
          condLockedPassive,
          'on',
          customDmgNode(
            prod(percent(dm.lockedPassive.dmg), input.total.atk),
            'charged',
            { ...lockedPassiveData, ...hitEle[ele] }
          )
        )
      ),
    },
  } as const

  const nodeC3 = greaterEq(input.constellation, 3, 3)
  const nodeC5 = greaterEq(input.constellation, 5, 3)
  const data = dataObjForCharacterSheet(charKey, dmgFormulas, {
    premod: {
      skillBoost: nodeC5,
      burstBoost: nodeC3,
      enerRech_: nodeC2,
    },
    teamBuff: {
      premod: {
        ...nodesC6,
        anemo_enemyRes_: nodeC6,
      },
    },
  })
  infoMut(dmgFormulas.skill.initial_dmg, { multi: 2 })
  infoMut(dmgFormulas.skill.initial_max, { multi: 4 })
  return {
    condBurstAbsorption,
    condBurstAbsorptionPath,
    condC6,
    condC6Path,
    condCharKey,
    condLockedPassive,
    condSkillAbsorption,
    condSkillAbsorptionPath,
    data,
    dm,
    dmgFormulas,
    lockedPassive_charged_dmgInc,
    nodeC2,
    nodeC3,
    nodeC5,
    nodeC6,
    nodesC6,
  } as const
}
