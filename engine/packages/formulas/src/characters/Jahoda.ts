import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  equal,
  equalStr,
  greaterEq,
  greaterEqStr,
  infoMut,
  input,
  one,
  sum,
  tally,
  target,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  healNodeTalent,
  hitEle,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Jahoda' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]
const ele = allStats.char.data[key].ele!

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2x2
      skillParam_gen.auto[a++], // 3
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    fullyAimed: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    bombDmg: skillParam_gen.skill[s++],
    unfilledDmg: skillParam_gen.skill[s++],
    filledDmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    meowDmg: skillParam_gen.skill[s++],
    cd: skillParam_gen.skill[s++][0],
    unknown2: skillParam_gen.skill[s++][0],
    unknown105: skillParam_gen.skill[s++][0],
    energyRegen: skillParam_gen.skill[s++][0],
    energyRegenCd: skillParam_gen.skill[s++][0],
  },
  burst: {
    skillDmg: skillParam_gen.burst[b++],
    robotDmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    robotHealMult: skillParam_gen.burst[b++],
    robotHealFlat: skillParam_gen.burst[b++],
    lowestHealMult: skillParam_gen.burst[b++],
    lowestHealFlat: skillParam_gen.burst[b++],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    unknown24: skillParam_gen.burst[b++][0],
    unknown15: skillParam_gen.burst[b++][0],
  },
  passive1: {
    robot_dmg_mult_: skillParam_gen.passive1[0][0],
    robot_heal_mult_: skillParam_gen.passive1[1][0],
    robot_attackInterval: skillParam_gen.passive1[2][0],
  },
  passive2: {
    eleMas: skillParam_gen.passive2[0][0],
    duration: skillParam_gen.passive2[1][0],
  },
  constellation1: {
    chance: skillParam_gen.constellation1[0],
  },
  constellation4: {
    energyRegen: skillParam_gen.constellation4[0],
  },
  constellation6: {
    critRate_: skillParam_gen.constellation6[0],
    critDMG_: skillParam_gen.constellation6[1],
    duration: skillParam_gen.constellation6[2],
  },
} as const

const highestTeamElement = threshold(
  // If pyro >= tally for each element
  sum(
    greaterEq(tally.pyro, tally.hydro, 1),
    greaterEq(tally.pyro, tally.electro, 1),
    greaterEq(tally.pyro, tally.cryo, 1)
  ),
  3,
  // AND pyro is at least 1, then pyro is max
  greaterEqStr(tally.pyro, 1, 'pyro'),
  // If pyro wasn't greatest, check hydro >= tally for each remaining ele
  threshold(
    sum(
      greaterEq(tally.hydro, tally.electro, 1),
      greaterEq(tally.hydro, tally.cryo, 1)
    ),
    2,
    // AND hydro is at least 1, then hydro is max
    greaterEqStr(tally.hydro, 1, 'hydro'),
    // Compare electro and cryo together
    threshold(
      tally.electro,
      tally.cryo,
      // AND electro is at least 1, then electro is max
      greaterEqStr(tally.electro, 1, 'electro'),
      // By this point, cryo must be at least 1
      'cryo'
    )
  )
)

const secondHighestTeamElement = compareEq(
  highestTeamElement,
  'pyro',
  // Check HEC
  threshold(
    sum(
      greaterEq(tally.hydro, tally.electro, 1),
      greaterEq(tally.hydro, tally.cryo, 1)
    ),
    2,
    greaterEqStr(tally.hydro, 1, 'hydro'),
    threshold(
      tally.electro,
      tally.cryo,
      greaterEqStr(tally.electro, 1, 'electro'),
      'cryo'
    )
  ),
  compareEq(
    highestTeamElement,
    'hydro',
    // Check PEC
    threshold(
      sum(
        greaterEq(tally.pyro, tally.electro, 1),
        greaterEq(tally.pyro, tally.cryo, 1)
      ),
      2,
      greaterEqStr(tally.pyro, 1, 'pyro'),
      threshold(
        tally.electro,
        tally.cryo,
        greaterEqStr(tally.electro, 1, 'electro'),
        'cryo'
      )
    ),
    compareEq(
      highestTeamElement,
      'electro',
      // Check PHC
      threshold(
        sum(
          greaterEq(tally.pyro, tally.hydro, 1),
          greaterEq(tally.pyro, tally.cryo, 1)
        ),
        2,
        greaterEqStr(tally.pyro, 1, 'pyro'),
        threshold(
          tally.hydro,
          tally.cryo,
          greaterEqStr(tally.hydro, 1, 'hydro'),
          'cryo'
        )
      ),
      equalStr(
        highestTeamElement,
        'cryo',
        // Check PHE
        threshold(
          sum(
            greaterEq(tally.pyro, tally.hydro, 1),
            greaterEq(tally.pyro, tally.electro, 1)
          ),
          2,
          greaterEqStr(tally.pyro, 1, 'pyro'),
          threshold(
            tally.hydro,
            tally.electro,
            greaterEqStr(tally.hydro, 1, 'hydro'),
            'electro'
          )
        )
      )
    )
  )
)

export const a1_pyro_robot_dmg_mult_ = infoMut(
  sum(
    one,
    greaterEq(
      input.asc,
      1,
      greaterEq(
        sum(
          equal(highestTeamElement, 'pyro', 1),
          greaterEq(
            input.constellation,
            2,
            greaterEq(
              tally.moonsign,
              2,
              equal(secondHighestTeamElement, 'pyro', 1)
            )
          )
        ),
        1,
        dm.passive1.robot_dmg_mult_ - 1
      )
    )
  ),
  { unit: '%', pivot: true }
)
export const a1_hydro_robot_heal_mult_ = infoMut(
  sum(
    one,
    greaterEq(
      input.asc,
      1,
      greaterEq(
        sum(
          equal(highestTeamElement, 'hydro', 1),
          greaterEq(
            input.constellation,
            2,
            greaterEq(
              tally.moonsign,
              2,
              equal(secondHighestTeamElement, 'hydro', 1)
            )
          )
        ),
        1,
        dm.passive1.robot_heal_mult_ - 1
      )
    )
  ),
  { unit: '%', pivot: true }
)

export const [condA4HealPath, condA4Heal] = cond(key, 'a4Heal')
export const a4Heal_eleMasDisp = infoMut(
  greaterEq(input.asc, 4, equal(condA4Heal, 'on', dm.passive2.eleMas)),
  { path: 'eleMas', isTeamBuff: true }
)
const [, condA4Recipient] = cond(key, 'a4Recipient')
const a4Heal_eleMas = compareEq(
  condA4Recipient,
  'on',
  a4Heal_eleMasDisp,
  equal(input.activeCharKey, target.charKey, a4Heal_eleMasDisp)
)

export const [condC6FlaskFullPath, condC6FlaskFull] = cond(key, 'c6FlaskFull')
export const c6FlaskFull_critRate_ = greaterEq(
  input.constellation,
  6,
  greaterEq(
    tally.moonsign,
    2,
    equal(
      condC6FlaskFull,
      'on',
      equal(target.flags.isMoonsign, 1, dm.constellation6.critRate_)
    )
  )
)
export const c6FlaskFull_critDMG_ = greaterEq(
  input.constellation,
  6,
  greaterEq(
    tally.moonsign,
    2,
    equal(
      condC6FlaskFull,
      'on',
      equal(target.flags.isMoonsign, 1, dm.constellation6.critDMG_)
    )
  )
)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    fullyAimed: dmgNode('atk', dm.charged.fullyAimed, 'charged', {
      hit: { ele: constant(ele) },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    bombDmg: dmgNode('atk', dm.skill.bombDmg, 'skill'),
    unfilledDmg: dmgNode('atk', dm.skill.unfilledDmg, 'skill'),
    filledDmg: dmgNode('atk', dm.skill.filledDmg, 'skill'),
    meowDmgPyro: greaterEq(
      tally.moonsign,
      2,
      dmgNode('atk', dm.skill.meowDmg, 'skill', hitEle.pyro)
    ),
    meowDmgHydro: greaterEq(
      tally.moonsign,
      2,
      dmgNode('atk', dm.skill.meowDmg, 'skill', hitEle.hydro)
    ),
    meowDmgElectro: greaterEq(
      tally.moonsign,
      2,
      dmgNode('atk', dm.skill.meowDmg, 'skill', hitEle.electro)
    ),
    meowDmgCryo: greaterEq(
      tally.moonsign,
      2,
      dmgNode('atk', dm.skill.meowDmg, 'skill', hitEle.cryo)
    ),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.skillDmg, 'burst'),
    robotDmgPyro: greaterEq(
      tally.moonsign,
      2,
      dmgNode(
        'atk',
        dm.burst.robotDmg,
        'burst',
        hitEle.pyro,
        a1_pyro_robot_dmg_mult_
      )
    ),
    robotDmgHydro: greaterEq(
      tally.moonsign,
      2,
      dmgNode(
        'atk',
        dm.burst.robotDmg,
        'burst',
        hitEle.hydro,
        a1_pyro_robot_dmg_mult_
      )
    ),
    robotDmgElectro: greaterEq(
      tally.moonsign,
      2,
      dmgNode(
        'atk',
        dm.burst.robotDmg,
        'burst',
        hitEle.electro,
        a1_pyro_robot_dmg_mult_
      )
    ),
    robotDmgCryo: greaterEq(
      tally.moonsign,
      2,
      dmgNode(
        'atk',
        dm.burst.robotDmg,
        'burst',
        hitEle.cryo,
        a1_pyro_robot_dmg_mult_
      )
    ),
    robotHeal: healNodeTalent(
      'atk',
      dm.burst.robotHealMult,
      dm.burst.robotHealFlat,
      'burst',
      undefined,
      a1_hydro_robot_heal_mult_
    ),
    lowestHeal: healNodeTalent(
      'atk',
      dm.burst.lowestHealMult,
      dm.burst.lowestHealFlat,
      'burst',
      undefined,
      a1_hydro_robot_heal_mult_
    ),
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
  },
  teamBuff: {
    premod: {
      eleMas: a4Heal_eleMas,
      critRate_: c6FlaskFull_critRate_,
      critDMG_: c6FlaskFull_critDMG_,
    },
  },
  flags: { isMoonsign: constant(1) },
})
