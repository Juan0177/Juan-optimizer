import { objKeyValMap } from '@genshin-optimizer/common/util'
import {
  allElementKeys,
  allStellarReactionKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  compareEq,
  constant,
  equal,
  equalStr,
  greaterEq,
  infoMut,
  input,
  lookup,
  max,
  min,
  type NumNode,
  naught,
  one,
  percent,
  prod,
  stellarDmgNode,
  subscript,
  sum,
  tally,
  target,
} from '@genshin-optimizer/gi/wr'
import { cond } from '../sheetUtil'
import {
  dataObjForCharacterSheet,
  dmgNode,
  hitEle,
  plungingDmgNodes,
} from './dataUtil'

export const key = 'Anastasya' satisfies CharacterKey
const skillParam_gen = allStats.char.skillParam[key]

let a = 0,
  s = 0,
  b = 0
export const dm = {
  normal: {
    hitArr: [
      skillParam_gen.auto[a++], // 1
      skillParam_gen.auto[a++], // 2
      skillParam_gen.auto[a++], // 3 (x2)
      skillParam_gen.auto[a++], // 4 (x3)
      skillParam_gen.auto[a++], // 5
    ],
  },
  charged: {
    aimed: skillParam_gen.auto[a++],
    fullyCharged: skillParam_gen.auto[a++],
  },
  plunging: {
    dmg: skillParam_gen.auto[a++],
    low: skillParam_gen.auto[a++],
    high: skillParam_gen.auto[a++],
  },
  skill: {
    tapDmg: skillParam_gen.skill[s++],
    holdDmg: skillParam_gen.skill[s++],
    crownDmg: skillParam_gen.skill[s++], // x2 per attack
    crownSc: skillParam_gen.skill[s++],
    crownSs: skillParam_gen.skill[s++],
    honorHitArr: [
      skillParam_gen.skill[s++], // 1
      skillParam_gen.skill[s++], // 2 (x2)
      skillParam_gen.skill[s++], // 3
      skillParam_gen.skill[s++], // 4 (x3)
      skillParam_gen.skill[s++], // 5 (x3)
    ],
    honorSgArr: [0, 1, 2, 3, 4].map(() => ({
      sc: skillParam_gen.skill[s++],
      ss: skillParam_gen.skill[s++],
    })),
    crownDuration: skillParam_gen.skill[s++][0],
    honorDuration: skillParam_gen.skill[s++][0],
    cd: skillParam_gen.skill[s++][0],
  },
  burst: {
    loveDmg: skillParam_gen.burst[b++],
    love_stellar_dmg_: skillParam_gen.burst[b++],
    crownSc: skillParam_gen.burst[b++],
    crownSs: skillParam_gen.burst[b++],
    triumphSc: skillParam_gen.burst[b++],
    triumphSs: skillParam_gen.burst[b++],
    evernightSc: skillParam_gen.burst[b++],
    evernightSs: skillParam_gen.burst[b++],
    doom1Dmg: skillParam_gen.burst[b++], // x5
    doomSgArr: [0, 1, 2].map(() => ({
      sc: skillParam_gen.burst[b++],
      ss: skillParam_gen.burst[b++],
    })),
    loveDuration: skillParam_gen.burst[b++][0],
    honorDuration: skillParam_gen.burst[b++][0],
    cd: skillParam_gen.burst[b++][0],
    enerCost: skillParam_gen.burst[b++][0],
  },
  passive1: {
    critDMG_: skillParam_gen.passive1[0][0],
    duration: skillParam_gen.passive1[1][0],
    linger: skillParam_gen.passive1[2][0],
  },
  passive2: {
    stellarswirl_mult_: skillParam_gen.passive2[1][0],
  },
  passive3: {
    ssDuration: skillParam_gen.passive3![0][0],
    baseDmgPer100Atk: skillParam_gen.passive3![1][0],
    maxBaseDmg: skillParam_gen.passive3![2][0],
  },
  constellation1: {
    cryo_atk_: skillParam_gen.constellation1[0],
    eleMas: skillParam_gen.constellation1[1],
    sealedMult: skillParam_gen.constellation1[2],
  },
  constellation2: {
    stellar_critDMG_: skillParam_gen.constellation2[0],
    honorMult: skillParam_gen.constellation2[2],
    stellar_specialDmg_: skillParam_gen.constellation2[4],
  },
  constellation4: {
    accoladesInc: skillParam_gen.constellation4[0],
  },
  constellation6: {
    triumphMult: skillParam_gen.constellation6[2],
    love_specialDmg_: skillParam_gen.constellation6[3],
    doomMult: skillParam_gen.constellation6[4],
    honor_specialDmg_: skillParam_gen.constellation6[5],
  },
} as const

export const [condBlessingPath, condBlessing] = cond(key, 'blessing') // love | honor
export const love = equal(condBlessing, 'love', 1)
const honor = equal(condBlessing, 'honor', 1)
export const [condBurstPath, condBurst] = cond(key, 'burstActive')
const burstActive = equal(condBurst, 'on', 1)
// Radiance: Stellar-Conduct ('on') or Radiance: Stellar Swirl ('ss')
export const [condRadiancePath, condRadiance] = cond(key, 'a0StellarRadianceSc')
const radianceSc = equal(condRadiance, 'on', 1)
const radianceSs = equal(condRadiance, 'ss', 1)
// Accolades (A1): normal / Anastasya Sealed (Love burst) / teammates Sealed (Honor burst)
export const [condAccoladesPath, condAccolades] = cond(key, 'accolades')
/* Kit-only ('on' | 'off'): the rotation times C2 (Love 30 s, Honor 15 s after the Skill) and C6
 * (30 s) itself. Unset, as in the UI, each effect follows the current Blessing. */
const [, condC2LoveWindow] = cond(key, 'c2LoveWindow')
const [, condC2HonorWindow] = cond(key, 'c2HonorWindow')
const [, condC6LoveWindow] = cond(key, 'c6LoveWindow')
const [, condC6HonorWindow] = cond(key, 'c6HonorWindow')
const windowOn = (
  window: typeof condC2LoveWindow,
  blessing: typeof love
): NumNode => lookup(window, { on: constant(1), off: constant(0) }, blessing)

const c1On = greaterEq(input.constellation, 1, 1)
const isSelf = compareEq(target.charKey, input.charKey, 1, 0)
// Number of "Accolades" units (1 unit = the base 12% CRIT DMG / C1 15% ATK or 60 EM).
const others = max(sum(...allElementKeys.map((ele) => tally[ele]), -1), 0)
// What each teammate gets of Anastasya's unit when it is split among them
const othersShare = subscript(others, [0, 1, 1 / 2, 1 / 3])
// C1 x3 applies only to the share split off Anastasya while she is Sealed (user-confirmed).
const c1SealedShare = compareEq(c1On, 1, dm.constellation1.sealedMult, 1)
// Units held by Anastasya herself
export const mkSelfUnits = () =>
  lookup(
    condAccolades,
    {
      on: constant(1),
      // Sealed (Love): her unit is split among the others; with C1 she keeps hers.
      loveSeal: c1On,
      // Teammates Sealed (Honor): she receives all of their units.
      honorSeal: sum(1, others),
    },
    naught
  )
// Units held by each teammate
export const mkOthersUnits = () =>
  lookup(
    condAccolades,
    {
      on: constant(1),
      // Own unit + an equal share of Anastasya's (x3 at C1): 12% -> 16% in a party of 4 (C1: 24%)
      loveSeal: sum(1, prod(othersShare, c1SealedShare)),
      // Sealed themselves: they lose theirs, with C1 they keep it.
      honorSeal: c1On,
    },
    naught
  )
const accoladesUnits = compareEq(isSelf, 1, mkSelfUnits(), mkOthersUnits())
const accoladesMult = prod(
  accoladesUnits,
  sum(
    one,
    greaterEq(input.constellation, 4, percent(dm.constellation4.accoladesInc))
  )
)
const a1_critDMG_ = greaterEq(
  input.asc,
  1,
  prod(accoladesMult, percent(dm.passive1.critDMG_)),
  { path: 'critDMG_', isTeamBuff: true }
)
/* C1: each Accolades copy carries the bonus type of the character it came from:
 * Cryo copy -> +15% ATK, non-Cryo copy -> +60 EM (CRIT DMG is the same for every copy).
 * - Nobody Sealed: everyone holds their own copy.
 * - Love (Anastasya Sealed): her Cryo copy is split among the allies and the shared part is x3 ->
 *   each of 3 allies gains one full Cryo copy; she keeps her own.
 * - Honor (allies Sealed): Anastasya receives every ally's copy (by the ally's element);
 *   Sealed allies keep their own.
 * Matches the community table (credits Kuroo) incl. C4 x1.3. */
export const mkC4Mult = () =>
  sum(
    one,
    greaterEq(input.constellation, 4, percent(dm.constellation4.accoladesInc))
  )
const cryoAllies = sum(tally.cryo, -1) // Cryo party members other than Anastasya
const nonCryoAllies = sum(others, prod(-1, cryoAllies))
export const mkAtkCopies = (self: NumNode, tCryo: NumNode) =>
  lookup(
    condAccolades,
    {
      on: tCryo,
      loveSeal: compareEq(
        self,
        1,
        constant(1),
        sum(tCryo, prod(othersShare, dm.constellation1.sealedMult))
      ),
      honorSeal: compareEq(self, 1, sum(1, cryoAllies), tCryo),
    },
    naught
  )
export const mkEmCopies = (self: NumNode, tCryo: NumNode) =>
  lookup(
    condAccolades,
    {
      on: sum(1, prod(-1, tCryo)),
      loveSeal: compareEq(self, 1, constant(0), sum(1, prod(-1, tCryo))),
      honorSeal: compareEq(self, 1, nonCryoAllies, sum(1, prod(-1, tCryo))),
    },
    naught
  )
const targetCryo = equal(target.charEle, 'cryo', 1)
const mkC1 = (copies: NumNode, base: NumNode | number) =>
  greaterEq(
    input.asc,
    1,
    greaterEq(input.constellation, 1, prod(copies, mkC4Mult(), base))
  )
const c1_atk_ = infoMut(
  mkC1(mkAtkCopies(isSelf, targetCryo), percent(dm.constellation1.cryo_atk_)),
  { path: 'atk_', isTeamBuff: true }
)
const c1_eleMas = infoMut(
  mkC1(mkEmCopies(isSelf, targetCryo), dm.constellation1.eleMas),
  { path: 'eleMas', isTeamBuff: true }
)

export const a4_stellarswirl_mult_ = greaterEq(
  input.asc,
  4,
  percent(dm.passive2.stellarswirl_mult_),
  { path: 'stellarswirl_mult_', isTeamBuff: true }
)
// Factories: each use gets its own node so display info (labels/units) never collides.
const mkA0 = () =>
  min(
    prod(percent(dm.passive3.baseDmgPer100Atk), input.total.atk, 1 / 100),
    percent(dm.passive3.maxBaseDmg)
  )
export const a0_stellarconduct_baseDmg_ = infoMut(mkA0(), {
  path: 'stellarconduct_baseDmg_',
  isTeamBuff: true,
})
export const a0_stellarswirl_baseDmg_ = infoMut(mkA0(), {
  path: 'stellarswirl_baseDmg_',
  isTeamBuff: true,
})

export const mkLove = () =>
  equal(
    love,
    1,
    equal(
      burstActive,
      1,
      subscript(input.total.burstIndex, dm.burst.love_stellar_dmg_, {
        unit: '%',
      })
    )
  )

export const mkC2Love = () =>
  greaterEq(
    input.constellation,
    2,
    equal(
      windowOn(condC2LoveWindow, love),
      1,
      percent(dm.constellation2.stellar_critDMG_)
    )
  )
const c2Honor_mult = sum(
  one,
  greaterEq(
    input.constellation,
    2,
    equal(
      windowOn(condC2HonorWindow, honor),
      1,
      percent(dm.constellation2.honorMult - 1)
    )
  )
)
export const mkC2Special = () =>
  greaterEq(
    input.constellation,
    2,
    percent(dm.constellation2.stellar_specialDmg_)
  )
export const mkC6LoveSpecial = () =>
  greaterEq(
    input.constellation,
    6,
    equal(
      windowOn(condC6LoveWindow, love),
      1,
      percent(dm.constellation6.love_specialDmg_)
    )
  )
export const mkC6HonorSpecial = () =>
  greaterEq(
    input.constellation,
    6,
    equal(
      windowOn(condC6HonorWindow, honor),
      1,
      percent(dm.constellation6.honor_specialDmg_)
    )
  )
const teamStellarObj = (
  mk: () => NumNode,
  suffix: '_dmg_' | '_critDMG_' | '_specialDmg_'
) => objKeyValMap(allStellarReactionKeys, (k) => [`${k}${suffix}`, mk()])
const mkTeamSpecial = () => sum(mkC2Special(), mkC6LoveSpecial())

const sg = (
  variant: 'stellarconduct' | 'stellarswirl',
  arr: number[],
  talent: 'skill' | 'burst',
  specialMultiplier?: NumNode
) =>
  stellarDmgNode(
    subscript(input.total[`${talent}Index`], arr, { unit: '%' }),
    'atk',
    variant,
    'cryo',
    undefined,
    specialMultiplier
  )
// Hits that are Stellar Glimmer only while in a Radiance state
const radianceOnly = (
  sc: number[],
  ss: number[],
  talent: 'skill' | 'burst',
  mult?: NumNode
) => ({
  sc: equal(radianceSc, 1, sg('stellarconduct', sc, talent, mult)),
  ss: equal(radianceSs, 1, sg('stellarswirl', ss, talent, mult)),
})
// Burst hits: Stellar-Conduct by default, Stellar Swirl while in Radiance: Stellar Swirl
const burstStellar = (sc: number[], ss: number[], mult?: NumNode) => ({
  sc: equal(radianceSs, 0, sg('stellarconduct', sc, 'burst', mult)),
  ss: equal(radianceSs, 1, sg('stellarswirl', ss, 'burst', mult)),
})

const honorMult = c2Honor_mult
const c6TriumphMult = constant(dm.constellation6.triumphMult)
const c6DoomMult = constant(dm.constellation6.doomMult)

export const dmgFormulas = {
  normal: Object.fromEntries(
    dm.normal.hitArr.map((arr, i) => [i, dmgNode('atk', arr, 'normal')])
  ),
  charged: {
    aimed: dmgNode('atk', dm.charged.aimed, 'charged'),
    fullyCharged: dmgNode(
      'atk',
      dm.charged.fullyCharged,
      'charged',
      hitEle.cryo
    ),
  },
  plunging: plungingDmgNodes('atk', dm.plunging),
  skill: {
    tapDmg: dmgNode('atk', dm.skill.tapDmg, 'skill'),
    holdDmg: dmgNode('atk', dm.skill.holdDmg, 'skill'),
    crownDmg: dmgNode('atk', dm.skill.crownDmg, 'skill'),
    ...(() => {
      const r = radianceOnly(dm.skill.crownSc, dm.skill.crownSs, 'skill')
      return { crownSc: r.sc, crownSs: r.ss }
    })(),
    ...Object.fromEntries(
      dm.skill.honorHitArr.flatMap((arr, i) => {
        const r = radianceOnly(
          dm.skill.honorSgArr[i].sc,
          dm.skill.honorSgArr[i].ss,
          'skill',
          honorMult
        )
        return [
          [
            `honor${i}`,
            dmgNode('atk', arr, 'normal', hitEle.cryo, honorMult, 'skill'),
          ],
          [`honor${i}Sc`, r.sc],
          [`honor${i}Ss`, r.ss],
        ]
      })
    ),
  },
  burst: {
    loveDmg: dmgNode('atk', dm.burst.loveDmg, 'burst'),
    ...(() => {
      const crown = burstStellar(dm.burst.crownSc, dm.burst.crownSs)
      const triumph = burstStellar(dm.burst.triumphSc, dm.burst.triumphSs)
      const evernight = burstStellar(
        dm.burst.evernightSc,
        dm.burst.evernightSs,
        honorMult
      )
      return {
        crownSc: crown.sc,
        crownSs: crown.ss,
        triumphSc: triumph.sc,
        triumphSs: triumph.ss,
        evernightSc: evernight.sc,
        evernightSs: evernight.ss,
      }
    })(),
    doom1Dmg: dmgNode(
      'atk',
      dm.burst.doom1Dmg,
      'skill',
      hitEle.cryo,
      honorMult,
      'burst'
    ),
    ...Object.fromEntries(
      dm.burst.doomSgArr.flatMap(({ sc, ss }, i) => {
        const r = burstStellar(sc, ss, honorMult)
        return [
          [`doom${i}Sc`, r.sc],
          [`doom${i}Ss`, r.ss],
        ]
      })
    ),
  },
  passive3: {
    a0_stellarconduct_baseDmg_,
    a0_stellarswirl_baseDmg_,
  },
  constellation6: {
    ...(() => {
      const t = burstStellar(
        dm.burst.triumphSc,
        dm.burst.triumphSs,
        c6TriumphMult
      )
      const d = burstStellar(
        dm.burst.doomSgArr[2].sc,
        dm.burst.doomSgArr[2].ss,
        prod(c6DoomMult, honorMult)
      )
      return {
        triumphSc: greaterEq(input.constellation, 6, equal(love, 1, t.sc)),
        triumphSs: greaterEq(input.constellation, 6, equal(love, 1, t.ss)),
        doom3Sc: greaterEq(input.constellation, 6, equal(honor, 1, d.sc)),
        doom3Ss: greaterEq(input.constellation, 6, equal(honor, 1, d.ss)),
      }
    })(),
  },
}

export const burstC3 = greaterEq(input.constellation, 3, 3)
export const skillC5 = greaterEq(input.constellation, 5, 3)

export const data = dataObjForCharacterSheet(key, dmgFormulas, {
  premod: {
    burstBoost: burstC3,
    skillBoost: skillC5,
    ...teamStellarObj(mkC6HonorSpecial, '_specialDmg_'),
  },
  teamBuff: {
    premod: {
      critDMG_: a1_critDMG_,
      atk_: c1_atk_,
      eleMas: c1_eleMas,
      stellarswirl_mult_: a4_stellarswirl_mult_,
      stellarconduct_baseDmg_: mkA0(),
      stellarswirl_baseDmg_: mkA0(),
      ...teamStellarObj(mkLove, '_dmg_'),
      ...teamStellarObj(mkC2Love, '_critDMG_'),
      ...teamStellarObj(mkTeamSpecial, '_specialDmg_'),
    },
  },
  flags: {
    radiance: compareEq(
      condRadiance,
      'on',
      'sc',
      equalStr(condRadiance, 'ss', 'ss')
    ),
  },
})
infoMut(dmgFormulas.skill.crownDmg, { multi: 2 })
infoMut(dmgFormulas.burst.doom1Dmg, { multi: 5 })
