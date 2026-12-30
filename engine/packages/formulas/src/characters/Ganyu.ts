import { objKeyMap, range } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allElementKeys } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  constant,
  equal,
  greaterEq,
  infoMut,
  input,
  lookup,
  naught,
  percent,
  prod,
  subscript,
  sum,
  tally,
  target,
  unequal,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import { dataObjForCharacterSheet, dmgNode, plungingDmgNodes } from './dataUtil'
import { enlightened, targetEnlightened } from './enlightened'

export const key = 'Ganyu' satisfies CharacterKey
export const en = enlightened(key, 'yang')
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0,
  p1 = 0,
  p2 = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3
      skillParam_gen.auto[a++], // 4
      skillParam_gen.auto[a++], // 5
      skillParam_gen.auto[a++], // 6
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    aimedCharged: skillParam_gen.auto[a++],
    frostflake: skillParam_gen.auto[a++],
    frostflakeBloom: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    inheritedHp: skillParam_gen.skill[s++],
    dmg: skillParam_gen.skill[s++],
    duration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    dmg: skillParam_gen.burst[b++],
    duration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
    giantDmg: skillParam_gen.burst[b++],
    rampDmg_: skillParam_gen.burst[b++],
  },
  passive1: {
    duration: skillParam_gen.passive1[p1++][0],
    critRateInc: skillParam_gen.passive1[p1++][0],
  },
  passive2: {
    cryoDmgBonus: skillParam_gen.passive2[p2++][0],
    ele_dmg_: skillParam_gen.passive2[p2++][0],
  },
  lockedPassive: {
    lotusBloomMult: 4,
    codexBloomMult: 3,
    codexStacks: 2,
    grandAccord_critDMG_: 0.4,
  },
  constellation1: {
    opCryoRes: skillParam_gen.constellation1[0],
    duration: skillParam_gen.constellation1[1],
    enerRegen: skillParam_gen.constellation1[2],
    fieldBloom_dmg_: skillParam_gen.constellation1[3],
  },
  constellation2: {
    atk_: skillParam_gen.constellation2[0],
    atkDuration: 10,
    codexStacks: 3,
  },
  constellation4: {
    enlightenedStart: 0.05,
    enlightenedStep: 0.15,
    enlightenedMax: 0.5,
  },
  constellation6: {
    critDMG_: skillParam_gen.constellation6[0],
  },
} as const

/** Cryo characters in the party (Celestial Shower and the Enlightenment depend on 1 or 2+) */
export const oneCryo = equal(tally.cryo, 1, 1)
export const twoCryo = greaterEq(tally.cryo, 2, 1)
export const accordOneCryo = equal(en.accord, 1, oneCryo)
export const accordTwoCryo = equal(en.accord, 1, twoCryo)

export const [condA1Path, condA1] = cond(key, 'A1')
export const [condA4Path, condA4] = cond(key, 'A4')
export const [condC1Path, condC1] = cond(key, 'C1')
export const [condC4Path, condC4] = cond(key, 'C4')
export const cryo_enemyRes_ = greaterEq(
  input.constellation,
  1,
  equal('on', condC1, percent(dm.constellation1.opCryoRes))
)
export const cryo_dmg_disp = infoMut(
  greaterEq(
    input.asc,
    4,
    equal('on', condA4, percent(dm.passive2.cryoDmgBonus))
  ),
  { path: 'cryo_dmg_' }
)
// Enlightened: every party member in the field, not only the active one
const cryo_dmg_ = sum(
  unequal(
    en.isEnlightened,
    1,
    equal(input.activeCharKey, target.charKey, cryo_dmg_disp)
  ),
  equal(en.isEnlightened, 1, cryo_dmg_disp)
)
export const a4Ele_dmg_disp = equal(
  en.isEnlightened,
  1,
  greaterEq(input.asc, 4, equal('on', condA4, percent(dm.passive2.ele_dmg_)))
)
const { cryo_dmg_: a4EleCryo_dmg_, ...a4Ele_dmg_ } = objKeyMap(
  allElementKeys.map((ele) => `${ele}_dmg_` as const),
  () => targetEnlightened(a4Ele_dmg_disp)
)
const c4 = dm.constellation4
/**
 * C4: opponents in Celestial Shower take more DMG (game files: their DMG reduction goes below zero,
 * which the damage formula takes in the same bracket as DMG Bonus)
 */
export const c4_dmg_ = greaterEq(
  input.constellation,
  4,
  sum(
    unequal(
      en.isEnlightened,
      1,
      lookup(
        condC4,
        Object.fromEntries(range(1, 5).map((i) => [i, percent(0.05 * i)])),
        naught
      )
    ),
    equal(
      en.isEnlightened,
      1,
      lookup(
        condC4,
        Object.fromEntries(
          range(1, 5).map((i) => [
            i,
            percent(
              Math.min(
                Math.round(
                  (c4.enlightenedStart + c4.enlightenedStep * (i - 1)) * 100
                ) / 100,
                c4.enlightenedMax
              )
            ),
          ])
        ),
        naught
      )
    )
  ),
  { path: 'all_dmg_' }
)

export const [condBurstRampPath, condBurstRamp] = cond(key, 'burstRamp')
export const burstRampStacks = range(1, 4)
/**
 * Enlightened, 2+ Cryo characters: the shards' talent multiplier goes up by 10% of itself every 3 s
 * of Celestial Shower (game files: the shard's DMG % x a ratio from 1, +0.1 each 3 s; not DMG Bonus)
 */
export const burstRampMult_ = equal(
  en.isEnlightened,
  1,
  equal(
    twoCryo,
    1,
    lookup(
      condBurstRamp,
      Object.fromEntries(
        burstRampStacks.map((i) => [
          i,
          prod(i, subscript(input.total.burstIndex, dm.burst.rampDmg_)),
        ])
      ),
      naught
    )
  ),
  { unit: '%' }
)
const burstRampMult = sum(1, burstRampMult_)

export const [condC1FieldPath, condC1Field] = cond(key, 'c1Field')
const c1FieldBloom_dmg_ = greaterEq(
  input.constellation,
  1,
  equal(
    en.isEnlightened,
    1,
    equal(condC1Field, 'on', percent(dm.constellation1.fieldBloom_dmg_))
  )
)
// (its own row, not `all_dmg_`: a sheet's name for a stat path renames that stat everywhere)
export const c1FieldBloom_dmg_disp = infoMut(
  { ...c1FieldBloom_dmg_ },
  { unit: '%' }
)

export const [condC2DiscernmentPath, condC2Discernment] = cond(
  key,
  'c2Discernment'
)
export const c2Discernment_atk_ = greaterEq(
  input.constellation,
  2,
  equal(
    en.accord,
    1,
    equal(condC2Discernment, 'on', percent(dm.constellation2.atk_))
  )
)

export const [condC6CritPath, condC6Crit] = cond(key, 'c6Crit')
const c6Crit_critDMG_ = greaterEq(
  input.constellation,
  6,
  equal(
    en.accord,
    1,
    equal(condC6Crit, 'on', percent(dm.constellation6.critDMG_))
  )
)
export const c6Crit_critDMG_disp = infoMut(
  { ...c6Crit_critDMG_ },
  { path: 'critDMG_' }
)

export const grandAccord_critDMG_ = equal(
  en.isEnlightened,
  1,
  equal(en.grandAccord, 1, percent(dm.lockedPassive.grandAccord_critDMG_))
)

const a1CritRate_ = greaterEq(
  input.asc,
  1,
  equal(condA1, 'on', percent(dm.passive1.critRateInc))
)
const bloomPremod = {
  critRate_: a1CritRate_,
  all_dmg_: c1FieldBloom_dmg_,
  critDMG_: c6Crit_critDMG_,
}

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    aimedCharged: dmgNode('atk', dm.charged.aimedCharged, 'charged', {
      hit: { ele: constant('cryo') },
    }),
    frostflake: dmgNode('atk', dm.charged.frostflake, 'charged', {
      premod: { critRate_: a1CritRate_, critDMG_: c6Crit_critDMG_ },
      hit: { ele: constant('cryo') },
    }),
    frostflakeBloom: dmgNode('atk', dm.charged.frostflakeBloom, 'charged', {
      premod: bloomPremod,
      hit: { ele: constant('cryo') },
    }),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    inheritedHp: prod(
      subscript(input.total.skillIndex, dm.skill.inheritedHp),
      input.total.hp
    ),
    dmg: dmgNode('atk', dm.skill.dmg, 'skill'),
  },
  burst: {
    dmg: dmgNode('atk', dm.burst.dmg, 'burst', {}, burstRampMult),
    giantDmg: dmgNode('atk', dm.burst.giantDmg, 'burst'),
  },
  lockedPassive: {
    lotusBloom: equal(
      accordOneCryo,
      1,
      dmgNode(
        'atk',
        dm.charged.frostflakeBloom,
        'charged',
        { premod: bloomPremod, hit: { ele: constant('cryo') } },
        percent(dm.lockedPassive.lotusBloomMult)
      )
    ),
    codexBloom: equal(
      accordTwoCryo,
      1,
      dmgNode(
        'atk',
        dm.charged.frostflakeBloom,
        'charged',
        { premod: bloomPremod, hit: { ele: constant('cryo') } },
        percent(dm.lockedPassive.codexBloomMult)
      )
    ),
  },
}
export const nodeC3 = greaterEq(input.constellation, 3, 3)
export const nodeC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    skillBoost: nodeC5,
    burstBoost: nodeC3,
    atk_: c2Discernment_atk_,
    critDMG_: grandAccord_critDMG_,
  },
  teamBuff: {
    premod: {
      ...a4Ele_dmg_,
      cryo_dmg_: sum(cryo_dmg_, a4EleCryo_dmg_),
      all_dmg_: c4_dmg_,
      cryo_enemyRes_,
    },
  },
  flags: en.flags,
})
infoMut(dmgFormulas.skill.inheritedHp, { variant: 'heal' })
