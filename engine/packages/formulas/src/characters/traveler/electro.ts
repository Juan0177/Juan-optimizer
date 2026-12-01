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
  subscript,
  sum,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../../sheetUtil'
import {
  customDmgNode,
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
} from '../dataUtil'

export function electro(
  key: CharacterSheetKey,
  charKey: CharacterKey,
  dmgForms: { [key: string]: DisplaySub }
) {
  const elementKey: ElementKey = 'electro'
  const condCharKey = 'TravelerElectro'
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
      energyRestore: skillParam_gen.skill[s++],
      amulets: 2,
      amuletDuration: skillParam_gen.skill[s++][0],
      enerRech_: skillParam_gen.skill[s++][0],
      enerRech_duration: skillParam_gen.skill[s++][0],
      cd: skillParam_gen.skill[s++][0],
    },
    burst: {
      pressDmg: skillParam_gen.burst[b++],
      thunderDmg: skillParam_gen.burst[b++],
      thunderCd: 0.5,
      energyRestore: skillParam_gen.burst[b++],
      duration: skillParam_gen.burst[b++][0],
      cd: skillParam_gen.burst[b++][0],
      enerCost: skillParam_gen.burst[b++][0],
    },
    passive1: {
      cdRed: skillParam_gen.passive1[0][0],
    },
    passive2: {
      enerRech_: skillParam_gen.passive2[0][0],
    },
    lockedPassive: {
      charged_dmgInc: skillParam_gen.lockedPassive![7][0],
      cd: skillParam_gen.lockedPassive![8][0],
      delay: skillParam_gen.lockedPassive![9][0],
      dmg: skillParam_gen.lockedPassive![10][0],
    },
    constellation1: {
      addlAmulets: 1,
    },
    constellation2: {
      duration: skillParam_gen.constellation2[0],
      electro_enemyRes: skillParam_gen.constellation2[1],
    },
    constellation6: {
      numAttacks: skillParam_gen.constellation6[0],
      thunder_dmg_: skillParam_gen.constellation6[0],
      energyRestore: skillParam_gen.constellation6[1],
    },
  } as const

  const [condSkillAmuletPath, condSkillAmulet] = cond(
    condCharKey,
    `${elementKey}SkillAmulet`
  )
  const p2_enerRech_ = infoMut(
    greaterEq(
      input.asc,
      4,
      prod(input.premod.enerRech_, percent(dm.passive2.enerRech_))
    ),
    { unit: '%' }
  )
  const skillAmulet_enerRech_Disp = infoMut(
    equal(
      condSkillAmulet,
      'on',
      sum(percent(dm.skill.enerRech_), p2_enerRech_)
    ),
    { path: 'enerRech_' }
  )
  const skillAmulet_enerRech_ = equal(
    input.activeCharKey,
    target.charKey,
    skillAmulet_enerRech_Disp
  )

  const [condC2ThunderPath, condC2Thunder] = cond(
    condCharKey,
    `${elementKey}C2Thunder`
  )
  const c2Thunder_electro_enemyRes_ = greaterEq(
    input.constellation,
    2,
    equal(condC2Thunder, 'on', dm.constellation2.electro_enemyRes)
  )

  const [, condLockedPassive] = cond('Traveler', 'lockedPassive')
  const lockedPassive_charged_dmgInc = equal(
    condLockedPassive,
    'on',
    prod(percent(dm.lockedPassive.charged_dmgInc), input.total.atk)
  )
  const lockedPassiveData = inferInfoMut({
    ...hitEle.electro,
    premod: { charged_dmgInc: lockedPassive_charged_dmgInc },
  })

  const dmgFormulas = {
    ...dmgForms,
    skill: {
      dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
    },
    burst: {
      pressDmg: dmgNode('atk', dm.burst.pressDmg, 'burst'),
      thunderDmg: dmgNode('atk', dm.burst.thunderDmg, 'burst'),
      thirdThunderDmg: greaterEq(
        input.constellation,
        6,
        customDmgNode(
          prod(
            subscript(input.total.burstIndex, dm.burst.thunderDmg, {
              unit: '%',
            }),
            percent(dm.constellation6.thunder_dmg_),
            input.total.atk
          ),
          'burst',
          { hit: { ele: constant(elementKey) } }
        )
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
      lightningDmg: equal(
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

  const burstC3 = greaterEq(input.constellation, 3, 3)
  const skillC5 = greaterEq(input.constellation, 5, 3)

  const data = dataObjForCharacterSheet(charKey, dmgFormulas, {
    premod: {
      skillBoost: skillC5,
      burstBoost: burstC3,
    },
    teamBuff: {
      premod: {
        electro_enemyRes_: c2Thunder_electro_enemyRes_,
      },
      total: {
        enerRech_: skillAmulet_enerRech_, // In total to avoid loops
      },
    },
  })

  return {
    burstC3,
    c2Thunder_electro_enemyRes_,
    condC2Thunder,
    condC2ThunderPath,
    condCharKey,
    condLockedPassive,
    condSkillAmulet,
    condSkillAmuletPath,
    data,
    dm,
    dmgFormulas,
    lockedPassive_charged_dmgInc,
    p2_enerRech_,
    skillAmulet_enerRech_Disp,
    skillC5,
  } as const
}
