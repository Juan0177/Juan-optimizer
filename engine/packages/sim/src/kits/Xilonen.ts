import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { RotationAction } from '../parse'
import type { SimContext } from '../types'
import { defineKit } from '../types'
import {
  enemyHitlag,
  flatEnergy,
  GCSIM,
  inStance,
  joined,
  type NormalHit,
  normalString,
  particleMarker,
  pressFrames,
  rotationBuffsOf,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/xilonen, main as of 2026-11-10. */

const xilonenNormals: NormalHit[] = [
  {
    hitmarks: [18],
    hitlag: [6],
    toNormal: 20,
    toCharged: 26,
    toAbil: 18,
    frames: 34,
  },
  {
    hitmarks: [16, 32],
    hitlag: [6, 6],
    worldTimeHits: true,
    toNormal: 46,
    toCharged: 39,
    toAbil: 32,
    frames: 57,
  },
  {
    hitmarks: [22],
    hitlag: [8],
    toNormal: 57,
    toCharged: 70,
    toAbil: 22,
    frames: 70,
  },
]

/** Our sheet's node for each hit: N2's two hits share one node (2 x 2) */
const xilonenNodes = [[0], [1, 1], [2]]

/** Blade Roller (in Nightsoul): four steps, one hit each (our sheet's ns0 to ns3) */
const rollerNormals: NormalHit[] = [
  {
    hitmarks: [17],
    hitlag: [6],
    toNormal: 20,
    toCharged: 44,
    toAbil: 17,
    frames: 44,
  },
  {
    hitmarks: [17],
    hitlag: [2],
    toNormal: 28,
    toCharged: 48,
    toAbil: 17,
    frames: 48,
  },
  {
    hitmarks: [22],
    hitlag: [2],
    toNormal: 30,
    toCharged: 50,
    toAbil: 22,
    frames: 50,
  },
  {
    hitmarks: [32],
    hitlag: [4],
    toNormal: 68,
    toCharged: 69,
    toAbil: 32,
    frames: 69,
  },
]

/**
 * Nightsoul: 45 points, drained 5 a second and spent by dashes (5) and dash-jumps (20).
 * It lasts until its points run out or its 9 s timer ends (C1: x1.45 timer, x0.7 cost).
 */
const nsStartPoints = 45
const nsDrain = 5
const nsMul = (c: number) => (c >= 1 ? 0.7 : 1)
const nsTimer = (c: number) => (c >= 1 ? 783 : 540)

/** Her moves in Nightsoul's Blessing: the buttons with their own frames there */
const NIGHTSOUL_MOVES: Partial<Record<RotationAction['kind'], string>> = {
  normal: 'Blade Roller',
  skill: "End Nightsoul's Blessing",
  plunge: 'High Plunge (Nightsoul)',
}

/** Nightsoul's Blessing, on Xilonen's clock (hitlag holds it) */
interface Nightsoul {
  /** Points at frame `at` */
  points: number
  at: number
  /** The 9 s (or 13 s) timer's end */
  timerEnd: number
}

interface XilonenState {
  /** (these times are frames of her clock) */
  ns?: Nightsoul
  /** When this Nightsoul began */
  entered: number
  /** Her Normal or Plunging Attack's state ends */
  attackUntil: number
  /** A4's 14 s ICD ends */
  a4Until: number
  /** Bumped whenever the plan changes or Nightsoul ends: stale end timers do nothing */
  nsGen: number
  /** C6's pause ICD ends */
  c6Until: number
  /** C6's 5 s window ends: Nightsoul points are not spent in it */
  c6End: number
  /** C6's +300% DEF window is on (it also ends with Nightsoul); its token */
  c6On: boolean
  c6Token: number
}

/** Her own clock: hitlag holds it */
const clock = (ctx: SimContext) => ctx.characterFrame('Xilonen')

/** Points left at frame t (no drain before `at`, which C6 moves later to pause it) */
const pointsAt = (ns: Nightsoul, t: number, mul: number) =>
  Math.max(0, ns.points - (Math.max(0, t - ns.at) / 60) * nsDrain * mul)

/** When Nightsoul ends: the timer, or the points run out */
const nsEndAt = (ns: Nightsoul, mul: number) =>
  Math.min(ns.timerEnd, ns.at + (ns.points / (nsDrain * mul)) * 60)

const nsActive = (s: XilonenState, t: number, c: number) =>
  s.ns !== undefined && t < nsEndAt(s.ns, nsMul(c))

/** Spend points (x the consumption multiplier) at frame t */
function spend(ns: Nightsoul, t: number, amount: number, mul: number) {
  ns.points = Math.max(0, pointsAt(ns, t, mul) - amount * mul)
  ns.at = Math.max(ns.at, t)
}

/**
 * Nightsoul ends (timer, points, recast or swap): gcsim's exitNightsoul starts the skill's 7 s
 * cooldown at that moment
 */
function exitNightsoul(ctx: SimContext, s: XilonenState) {
  if (s.ns === undefined) return
  s.ns = undefined
  s.nsGen++
  ctx.stamina.holdRecovery(false)
  // gcsim's exitNightsoul deletes C6's DMG window
  c6Off(ctx, s)
  // the Geo Sampler applied its RES shred every 0.3 s, 1 s of the enemy's clock each: the last one
  // outlasts the blessing
  ctx.state('Xilonen', ['Xilonen', 'nsBlessing'], '')
  ctx.buff(
    'Xilonen',
    ['Xilonen', 'nsBlessing'],
    'on',
    0,
    60 - ((clock(ctx) - s.entered) % 18),
    { hitlag: 'enemy' }
  )
  ctx.setCooldown('skill', 420)
}

/**
 * (Re)plans Nightsoul's end after its points or timer change. It outlasts a Normal or Plunging
 * Attack: gcsim ends it with the attack's state
 */
function replan(ctx: SimContext, s: XilonenState, ns: Nightsoul, c: number) {
  const gen = ++s.nsGen
  const leave = (cx: SimContext) => {
    if (s.nsGen !== gen) return
    const attacking = s.attackUntil - clock(cx)
    if (attacking > 0) cx.atCharacter('Xilonen', attacking, leave)
    else exitNightsoul(cx, s)
  }
  const left = Math.ceil(nsEndAt(ns, nsMul(c)) - clock(ctx))
  if (left > 0) ctx.atCharacter('Xilonen', left, leave)
  else leave(ctx)
}

/**
 * Her attacks outside Nightsoul: the sheet's Nightsoul condition (A1's +30% Normal and Plunging
 * DMG, which gcsim gives only to Nightsoul-aligned attacks) lingers 1 s after it ends for the
 * Sampler's shred, so these pin it off (the Geo shred does not matter to physical hits)
 */
const notNightsoul = [
  { owner: 'Xilonen' as const, path: ['Xilonen', 'nsBlessing'], value: '' },
]

/** Converted Samplers: the other members of Pyro, Hydro, Cryo or Electro */
const converted = (ctx: SimContext) =>
  (['pyro', 'hydro', 'cryo', 'electro'] as const).reduce(
    (n, e) => n + ctx.partyCount(e),
    0
  )

/** A1: a Blade Roller hit's 35 points at frame `t`. True if they reach 90: they are all spent */
function a1Points(ns: Nightsoul, t: number, c: number) {
  const points = pointsAt(ns, t, nsMul(c))
  // (no points while they are spent: C6 can hold the blessing at 0, gcsim's a1cb)
  if (points < 0.001) return false
  const full = points + 35 >= 90
  ns.points = full ? 0 : points + 35
  ns.at = Math.max(ns.at, t)
  return full
}

/** C6's 5 s pause from frame `t` */
function pauseNightsoul(ns: Nightsoul, t: number, c: number) {
  ns.points = pointsAt(ns, t, nsMul(c))
  ns.at = t + 5 * 60
  ns.timerEnd += 5 * 60
}

/**
 * A1 (with two or more converted Samplers): each Blade Roller hit gives 35 Nightsoul points. At
 * the 90-point limit they burst: the points are spent (Nightsoul ends unless C6 holds it), every
 * Sampler's RES shred lasts 15 s, and A4 gives +20% DEF for 15 s (14 s ICD).
 */
function rollerHit(ctx: SimContext, s: XilonenState, c: number) {
  const ns = s.ns
  if (ns === undefined || converted(ctx) < 2) return
  if (a1Points(ns, clock(ctx), c)) {
    ctx.consumeNightsoul(90)
    // shred refreshed every 0.3 s for 15 s, each lasting 1 s
    ctx.buff('Xilonen', ['Xilonen', 'sourceActive'], 'on', 0, 15 * 60 + 48)
    // C2: Electro members get their Elemental Burst CD reduced by 6 s (and 25 Energy)
    if (c >= 2)
      for (const m of ctx.members)
        if (getCharEle(m) === 'electro') {
          ctx.reduceCooldown('burst', 360, m)
          flatEnergy(ctx, 0, 25, 'Xilonen C2', { owner: 'Xilonen', to: m })
        }
    if (clock(ctx) >= s.a4Until) {
      s.a4Until = clock(ctx) + 14 * 60
      ctx.nightsoulBurst()
    }
  }
  replan(ctx, s, ns, c)
}

/**
 * How many of `count` presses are Blade Rollers: those that start while Nightsoul lasts, with what
 * A1's points and C6's pause change on the way. Her attack's state then lasts until `s.attackUntil`
 */
function rollerPresses(
  ctx: SimContext,
  s: XilonenState,
  count: number,
  c: number
) {
  const first = ctx.normalSequence(rollerNormals.length, 0, true)
  const ns = { ...s.ns! }
  let { c6Until } = s
  let t = clock(ctx)
  for (let k = 0; k < count; k++) {
    s.attackUntil = t
    if (k && t >= nsEndAt(ns, nsMul(c))) return k
    if (c >= 6 && t >= c6Until) {
      c6Until = t + 15 * 60
      pauseNightsoul(ns, t, c)
    }
    const row = rollerNormals[(first + k) % rollerNormals.length]
    if (converted(ctx) >= 2) a1Points(ns, t + row.hitmarks[0], c)
    s.attackUntil = t + row.frames
    t += pressFrames(row, ctx.normalAttackSpeed(k > 0)).framesInto.normal
  }
  return count
}

/** C6 (Imperishable Night Carnival): attacks, dashes and plunges in Nightsoul pause it 5 s */
function c6(ctx: SimContext, s: XilonenState, c: number) {
  const ns = s.ns
  const now = clock(ctx)
  if (c < 6 || ns === undefined || !nsActive(s, now, c) || now < s.c6Until)
    return
  s.c6Until = now + 15 * 60
  s.c6End = now + 5 * 60
  pauseNightsoul(ns, now, c)
  // +300% DEF as Normal and Plunging DMG for 5 s, cut short when Nightsoul ends
  const token = ++s.c6Token
  if (!s.c6On) {
    s.c6On = true
    ctx.state('Xilonen', ['Xilonen', 'c6Imperishable'], 'on')
  }
  ctx.atCharacter('Xilonen', 5 * 60, (cx) => {
    if (s.c6Token === token) c6Off(cx, s)
  })
  // and heals the party for 120% DEF every 1.5 s while it lasts
  for (let k = 1; k <= 3; k++)
    ctx.at(90 * k, (cx) => {
      if (s.c6Token !== token || !s.c6On) return
      cx.hit(0, {
        path: ['_heal', 'constellation6', 'heal'],
        tag: 'other',
        element: 'physical',
        healTargets: [...cx.members],
        label: 'Imperishable Night Carnival (Heal)',
      })
    })
  replan(ctx, s, ns, c)
}

function c6Off(ctx: SimContext, s: XilonenState) {
  if (!s.c6On) return
  s.c6On = false
  s.c6Token++
  ctx.state('Xilonen', ['Xilonen', 'c6Imperishable'], '')
}

export const kit = defineKit({
  characterKey: 'Xilonen',
  element: 'geo',
  source: `${GCSIM}/xilonen`,
  nightsoul(ctx, s: XilonenState) {
    const c = ctx.constellation('Xilonen')
    return {
      active: s.ns !== undefined,
      points: s.ns ? pointsAt(s.ns, clock(ctx), nsMul(c)) : 0,
      max: 90,
    }
  },
  onNightsoulBurst(ctx) {
    ctx.buff('Xilonen', ['Xilonen', 'nsBurst'], 'on', 1, 900, {
      hitlag: 'recipient',
    })
  },
  simOnlyBuffs: rotationBuffsOf('Xilonen', { sourceActive: 0 }),
  init: (): XilonenState => ({
    entered: 0,
    attackUntil: -1,
    a4Until: -1,
    nsGen: 0,
    c6Until: -1,
    c6End: -1,
    c6On: false,
    c6Token: 0,
  }),
  // In Nightsoul's Blessing her normal attacks are Blade Roller, her E ends the blessing and her
  // plunge is the Nightsoul high plunge: each with frames of its own
  variant(ctx, s: XilonenState, action) {
    const label = NIGHTSOUL_MOVES[action.kind]
    const on =
      action.kind === 'skill'
        ? s.ns !== undefined
        : nsActive(s, clock(ctx), ctx.constellation('Xilonen'))
    return label && on
      ? { key: 'nightsoul', label, mode: "Nightsoul's Blessing" }
      : undefined
  },
  staminaCost: (ctx, s: XilonenState, action) =>
    action.kind === 'dash' &&
    nsActive(s, clock(ctx), ctx.constellation('Xilonen'))
      ? 0
      : undefined,
  act(ctx, s: XilonenState, action, previous) {
    const c = ctx.constellation('Xilonen')
    // Nightsoul ran out (timer or points) in her last attack: it ends as she does something else
    s.attackUntil = -1
    if (action.kind !== 'skill' && !nsActive(s, clock(ctx), c))
      exitNightsoul(ctx, s)
    switch (action.kind) {
      case 'normal': {
        const count = action.count ?? 1
        const plain = (c2: SimContext, n: number) =>
          normalString(
            xilonenNormals,
            n,
            (i, d, j) =>
              c2.hit(d, {
                path: ['normal', `${xilonenNodes[i][j]}`],
                tag: 'normal',
                element: 'physical',
                applies: true,
                durability: 25,
                icd: 'normal',
                label: `N${i + 1}${j ? ` (hit ${j + 1})` : ''}`,
                states: notNightsoul,
              }),
            c2
          )
        if (!nsActive(s, clock(ctx), c)) return plain(ctx, count)
        // each press is a Blade Roller only while Nightsoul lasts
        const rollers = rollerPresses(ctx, s, count, c)
        const string = normalString(
          rollerNormals,
          rollers,
          (i, d) => {
            ctx.hit(d, {
              path: ['normal', `ns${i}`],
              tag: 'normal',
              element: 'geo',
              applies: true,
              durability: 25,
              icd: 'XilonenSkate',
              nightsoul: true,
              label: `Blade Roller ${i + 1}`,
            })
            ctx.at(d, (c2) => rollerHit(c2, s, c))
          },
          inStance(ctx)
        )
        c6(ctx, s, c)
        for (const { offset } of string.normalStarts!.slice(1))
          ctx.at(offset, (c2) => c6(c2, s, c))
        return joined(ctx, string, count - rollers, plain)
      }
      case 'charged':
        // gcsim: Xilonen cannot Charged Attack in Nightsoul
        if (nsActive(s, clock(ctx), c))
          return {
            frames: 0,
            failed: 'Xilonen cannot Charged Attack in Nightsoul',
          }
        ctx.hit(23, {
          path: ['charged', 'dmg'],
          blunt: true,
          poiseDamage: 120,
          tag: 'charged',
          element: 'physical',
          applies: true,
          durability: 25,
          icd: 'normal',
          label: 'Charged Attack',
          states: notNightsoul,
        })
        return {
          frames: 42,
          framesInto: { burst: 40, dash: 23, jump: 23, swap: 27 },
        }
      case 'skill': {
        if (s.ns !== undefined) {
          // Nightsoul is up: the skill ends it (1 frame), and the cooldown starts now
          exitNightsoul(ctx, s)
          return { frames: 1 }
        }
        // Yohual's Scratch: enters Nightsoul (its Geo hit at 6 frames)
        ctx.note('Xilonen: A1 and A4 are assumed unlocked.')
        s.entered = clock(ctx)
        s.ns = {
          points: nsStartPoints,
          at: s.entered,
          timerEnd: s.entered + nsTimer(c),
        }
        // 5 Stamina, up to 15 at least; none comes back during the blessing
        ctx.stamina.restore(Math.max(5, 15 - ctx.stamina.value))
        ctx.stamina.holdRecovery(true)
        // the skill cannot be recast for 1 s (gcsim's xilonen-e-recast-cd)
        ctx.setCooldown('skillRecast', 60)
        // the Geo Sampler's shred and A1's Normal Attack DMG (the sheet's Nightsoul conditional)
        ctx.state('Xilonen', ['Xilonen', 'nsBlessing'], 'on')
        replan(ctx, s, s.ns, c)
        ctx.hit(6, {
          path: ['skill', 'rushDmg'],
          tag: 'skill',
          element: 'geo',
          applies: true,
          durability: 25,
          icd: 'skill',
          nightsoul: true,
          label: "Yohual's Scratch",
          snapshotDelay: 6,
        })
        enemyHitlag(ctx, 6)
        // its 4 particles (gcsim's particleCB on this hit)
        particleMarker(ctx, 6, "Yohual's Scratch particles")
        return {
          frames: 20,
          framesInto: { normal: 19, dash: 15, jump: 15, swap: 19 },
        }
      }
      case 'burst': {
        // Ebullient Rhythm heals when two or more samplers are converted; otherwise the Follow-Up Beats hit
        const samplers = (['pyro', 'hydro', 'cryo', 'electro'] as const).reduce(
          (n, e) => n + ctx.partyCount(e),
          0
        )
        ctx.hit(96, {
          path: ['burst', 'skillDmg'],
          tag: 'burst',
          element: 'geo',
          applies: true,
          durability: 25,
          icd: 'burst',
          nightsoul: true,
          label: 'Ocelotlicue Point!',
        })
        if (samplers < 2)
          for (const hitmark of [128, 164])
            ctx.hit(hitmark, {
              path: ['burst', 'beatDmg'],
              tag: 'burst',
              element: 'geo',
              applies: true,
              durability: 25,
              icd: 'burst',
              nightsoul: true,
              label: 'Follow-Up Beat',
            })
        else
          for (const t of [185, 274, 362, 450, 539, 627, 716, 805])
            ctx.hit(t, {
              path: ['_heal', 'burst', 'heal'],
              tag: 'other',
              element: 'physical',
              label: 'Ebullient Rhythm (Heal)',
            })
        return {
          cooldown: { key: 'burst', frames: 900 },
          frames: 101,
          framesInto: { normal: 95, skill: 93, dash: 95, jump: 94, swap: 92 },
        }
      }
      case 'plunge': {
        // In Nightsoul the plunge is the Geo, DEF-based high plunge (gcsim's only Nightsoul plunge)
        if (nsActive(s, clock(ctx), c)) {
          s.attackUntil = clock(ctx) + 77
          ctx.hit(39, {
            path: ['plunging', 'ns_high'],
            tag: 'plunge',
            element: 'geo',
            applies: true,
            durability: 25,
            icd: 'none',
            nightsoul: true,
            label: 'High Plunge (Nightsoul)',
          })
          // A1: the Nightsoul plunge's hit gives points like a Blade Roller (gcsim's a1cb)
          ctx.at(39, (cx) => rollerHit(cx, s, c))
          c6(ctx, s, c)
          return {
            frames: 77,
            framesInto: {
              normal: 55,
              skill: 56,
              burst: 55,
              dash: 39,
              swap: 57,
            },
          }
        }
        // Low Plunge otherwise (P: the rotation does not give the height)
        ctx.hit(47, {
          path: ['plunging', 'low'],
          tag: 'plunge',
          element: 'physical',
          applies: true,
          durability: 25,
          icd: 'none',
          label: 'Low Plunge',
          states: notNightsoul,
        })
        return {
          frames: 75,
          framesInto: { normal: 59, skill: 59, burst: 58, dash: 47, swap: 60 },
        }
      }
      case 'dash': {
        // a dash in Nightsoul costs 5 points (none while C6's 5 s window holds the points)
        if (s.ns !== undefined && clock(ctx) >= s.c6End) {
          spend(s.ns, clock(ctx), 5, nsMul(c))
          replan(ctx, s, s.ns, c)
        }
        c6(ctx, s, c)
        return { frames: 22, framesInto: { jump: 3 } }
      }
      case 'jump': {
        // a jump right after a dash costs 20 points in Nightsoul
        const afterDash = previous?.kind === 'dash'
        if (afterDash && s.ns !== undefined && clock(ctx) >= s.c6End) {
          spend(s.ns, clock(ctx), 20, nsMul(c))
          replan(ctx, s, s.ns, c)
        }
        return {
          frames: afterDash ? 37 : 32,
          framesInto: { plunge: 5 },
        }
      }
      default:
        return { frames: 30 }
    }
  },
  countedBuffs(hits, c) {
    // C4 (Blooming): each member's next 6 Normal, Charged or Plunging hits within 15 s of entering
    // Nightsoul (Yohual's Scratch) get the DEF-based DMG bonus
    if (c < 4) return { buffs: [], extraHits: [] }
    const covered = new Set<number>()
    const left = new Map<CharacterKey, number>()
    let until = -1
    hits.forEach((h, i) => {
      if (
        h.characterKey === 'Xilonen' &&
        h.path[0] === 'skill' &&
        h.path[1] === 'rushDmg'
      ) {
        until = h.t + 15 * 60
        left.clear()
        return
      }
      if (h.t >= until || !['normal', 'charged', 'plunge'].includes(h.tag))
        return
      const n = left.get(h.characterKey) ?? 6
      if (n <= 0) return
      left.set(h.characterKey, n - 1)
      covered.add(i)
    })
    return {
      buffs: [
        {
          owner: 'Xilonen',
          path: ['Xilonen', 'c4Blooming'],
          value: 'on',
          hits: covered,
        },
      ],
      extraHits: [],
    }
  },
  cooldownKey: (s: XilonenState, action) =>
    action.kind === 'skill'
      ? s.ns !== undefined
        ? 'skillRecast'
        : 'skill'
      : action.kind === 'burst'
        ? 'burst'
        : undefined,
  onSwapOut(ctx, s: XilonenState) {
    // Leaving the field ends Nightsoul in gcsim (OnCharacterSwap), which starts the skill's 7 s cooldown
    exitNightsoul(ctx, s)
  },
})
