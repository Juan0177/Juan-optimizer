import type { RotationAction } from '../parse'
import type { SimContext } from '../types'
import { defineKit, SPECIAL_NORMAL } from '../types'
import type { NormalHit } from './common'
import {
  GCSIM,
  joined,
  normalString,
  particleMarker,
  pausedBy,
  pressFrames,
  startDelays,
  templateJump,
} from './common'
import { bikeChargeTiming, SPIN, spinLeft } from './mavuikaSpin'
import type { MavHit, MavuikaState } from './mavuikaState'
import {
  BIKE_FINISHER_HITLAG,
  BURST_BUFF,
  BURST_BUFF_START,
  BURST_SPIRIT,
  burstState,
  clock,
  consUpdate,
  consume,
  enterBike,
  enterRing,
  gainPoints,
  hitAt,
  MAX_SPIRIT,
  maxPoints,
  SKILL_RECAST_CD,
  settle,
  spend,
  spiritMul,
} from './mavuikaState'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/mavuika, main as of 2026-11-10. */

/** Ring form normal attack string (N1..N4; N2 and N3 have several hits) */
const ringNormals: NormalHit[] = [
  {
    hitmarks: [21],
    hitlag: [9],
    toNormal: 31,
    toCharged: 31,
    toAbil: 21,
    frames: 40,
  },
  {
    hitmarks: [14, 26],
    hitlag: [7, 7],
    worldTimeHits: true,
    toNormal: 42,
    toCharged: 42,
    toAbil: 26,
    frames: 50,
  },
  {
    hitmarks: [28, 33, 39],
    hitlag: [4, 4, 4],
    worldTimeHits: true,
    toNormal: 46,
    toCharged: 47,
    toAbil: 39,
    frames: 59,
  },
  {
    hitmarks: [30],
    hitlag: [10],
    toNormal: 60,
    toCharged: 61,
    toAbil: 30,
    frames: 61,
  },
]

/** Flamestrider (bike form) normal attack string (N1..N5, one hit each) */
const bikeNormals: NormalHit[] = [
  {
    hitmarks: [19],
    hitlag: [6],
    toNormal: 23,
    toCharged: 33,
    toAbil: 19,
    frames: 39,
  },
  {
    hitmarks: [24],
    hitlag: [5],
    toNormal: 32,
    toCharged: 35,
    toAbil: 24,
    frames: 46,
  },
  {
    hitmarks: [31],
    hitlag: [3],
    toNormal: 35,
    toCharged: 40,
    toAbil: 31,
    frames: 50,
  },
  {
    hitmarks: [13],
    hitlag: [2],
    toNormal: 27,
    toCharged: 29,
    toAbil: 13,
    frames: 44,
  },
  { hitmarks: [37], toNormal: 68, toCharged: 64, toAbil: 37, frames: 70 },
]

/** Her moves on the Flamestrider (in the blessing): the buttons with their own frames there */
const FLAMESTRIDER_MOVES: Partial<Record<RotationAction['kind'], string>> = {
  normal: 'Flamestrider Normal Attack',
  charged: 'Flamestrider Charged Attack',
  skill: 'The Named Moment (Flamestrider)',
  plunge: 'Flamestrider Plunging Attack',
  dash: 'Flamestrider Sprint',
  jump: 'Flamestrider Jump',
}

/** How many of `count` presses start on the Flamestrider, before its Nightsoul runs out */
function bikePresses(ctx: SimContext, state: MavuikaState, count: number) {
  const s = { ...state }
  const cons = ctx.constellation('Mavuika')
  const first = ctx.normalSequence(bikeNormals.length, 0)
  let start = clock(ctx)
  for (let k = 0; k < count; k++) {
    settle(s, start, cons)
    if (k && !s.blessing) return k
    const row = bikeNormals[(first + k) % bikeNormals.length]
    spend(s, start + row.hitmarks[0], 1, cons)
    start += pressFrames(row, ctx.normalAttackSpeed(k > 0)).framesInto.normal
  }
  return count
}

export const kit = defineKit({
  characterKey: 'Mavuika',
  element: 'pyro',
  gcsimFields: { fightingspirit: (_ctx, s: MavuikaState) => s.spirit },
  source: `${GCSIM}/mavuika`,
  nightsoul(ctx, state: MavuikaState) {
    const s = { ...state }
    settle(s, clock(ctx), ctx.constellation('Mavuika'))
    return {
      active: s.blessing,
      points: s.points,
      max: maxPoints(ctx.constellation('Mavuika')),
    }
  },
  onNightsoulBurst(ctx) {
    ctx.buff('Mavuika', ['Mavuika', 'a1NsBurst'], 'on', 1, 600, {
      hitlag: 'recipient',
    })
  },
  onNightsoulConsume(ctx, s: MavuikaState, actor, amount) {
    if (actor !== 'Mavuika' && amount > 0) {
      s.spirit = Math.min(
        MAX_SPIRIT,
        s.spirit + amount * spiritMul(ctx.constellation('Mavuika'))
      )
      s.lastGain = clock(ctx)
    }
  },
  meters: (_ctx, s: MavuikaState) => [
    {
      name: 'Fighting Spirit',
      value: Math.floor(s.spirit),
      max: MAX_SPIRIT,
      about:
        'Other members spending Nightsoul points give it, and so do any member’s Normal Attack hits (1.5, 0.1 s apart); her Burst needs 100 and spends it all.',
    },
  ],
  init: (): MavuikaState => ({
    points: 0,
    pointsAt: 0,
    blessing: false,
    spirit: MAX_SPIRIT,
    bike: false,
    burstStart: -1,
    burstEnd: -1,
    burstStacks: 0,
    chargeToken: 0,
    spinUntil: -1,
    ringSrc: -1,
    bikeSrc: -1,
    naIcd: -1,
    lastGain: Number.NEGATIVE_INFINITY,
    c1On: false,
    c2On: false,
    c6BikeReady: Number.NEGATIVE_INFINITY,
    c6RefundReady: Number.NEGATIVE_INFINITY,
    a4Token: 0,
    savedNormal: 0,
    lag: 0,
    lastJump: false,
    cons: 0,
    skillReadyAt: 0,
    recastCdEnd: Number.NEGATIVE_INFINITY,
  }),
  onStart(ctx, s: MavuikaState) {
    s.cons = ctx.constellation('Mavuika')
  },
  cooldownKey(state: MavuikaState, action, now) {
    if (action.kind === 'burst') return 'burst'
    if (action.kind !== 'skill') return undefined
    if (!action.hold && now < state.skillReadyAt) {
      const s = { ...state }
      settle(s, now - s.lag, s.cons)
      if (s.blessing) return 'skillRecast'
    }
    return 'skill'
  },
  // On the Flamestrider (in the blessing) her normal and charged attacks, E, dash, jump and the
  // plunge after that jump are the Flamestrider's own moves, with their own frames. While E is on
  // cooldown during Nightsoul's Blessing, tapping E recasts to switch between Ring and Flamestrider.
  variant(ctx, state: MavuikaState, action) {
    const s = { ...state }
    const cons = ctx.constellation('Mavuika')
    settle(s, clock(ctx), cons)
    if (
      action.kind === 'skill' &&
      !action.hold &&
      s.blessing &&
      ctx.cooldownReadyAt('skill') > ctx.now
    )
      return s.bike
        ? {
            key: 'recastRing',
            label: 'Switch to Ring',
            mode: 'Flamestrider',
          }
        : {
            key: 'recastBike',
            label: 'Switch to Flamestrider',
            mode: 'Ring',
          }
    if (!s.bike || !s.blessing) return undefined
    if (action.kind === 'plunge' && !s.lastJump) return undefined
    const label = FLAMESTRIDER_MOVES[action.kind]
    return label
      ? { key: 'flamestrider', label, mode: 'Flamestrider' }
      : undefined
  },
  // (her Flamestrider's finisher)
  chargeLetGo: (_s: MavuikaState, action) => (action.final ? SPIN : undefined),
  staminaCost(ctx, state: MavuikaState, action) {
    const s = { ...state }
    settle(s, clock(ctx), ctx.constellation('Mavuika'))
    if (s.bike && s.blessing) return 0
    return action.kind === 'charged' ? 50 : undefined
  },
  act(ctx, s: MavuikaState, action, previous) {
    const cons = ctx.constellation('Mavuika')
    s.cons = cons
    settle(s, clock(ctx), cons)
    consUpdate(ctx, s)
    const flame = s.bike && s.blessing
    s.lastJump = action.kind === 'jump'
    // Any non-charged action exits ChargeAttackState and cancels an unreached finisher (gcsim OnRemoved).
    const { spin } = s
    if (action.kind !== 'charged') {
      s.chargeToken++
      s.spin = undefined
      s.spinUntil = Math.min(s.spinUntil, clock(ctx))
    }
    switch (action.kind) {
      case 'normal': {
        const count = action.count ?? 1
        // (gcsim: a string begun on the Flamestrider goes on without it, at its 4th hit at most)
        const onFoot = (c: SimContext, n: number) => {
          if (s.savedNormal === ringNormals.length)
            c.normalSequence(ringNormals.length, ringNormals.length - 1)
          s.savedNormal = 0
          return normalString(
            ringNormals,
            n,
            (i, d) =>
              hitAt(c, s, d, {
                path: ['normal', `${i}`],
                tag: 'normal',
                element: 'physical',
                applies: true,
                icd: 'normal',
                label: `N${i + 1}`,
              }),
            c
          )
        }
        const goesOn = flame ? 'dash' : 'normal'
        if (previous?.kind !== goesOn || action.from) s.savedNormal = 0
        if (flame) {
          ctx.normalSequence(bikeNormals.length, s.savedNormal)
          const presses = bikePresses(ctx, s, count)
          const string = normalString(
            bikeNormals,
            presses,
            (i, d) => {
              hitAt(ctx, s, d, {
                path: ['skill', `normal${i + 1}Dmg`],
                tag: 'normal',
                element: 'pyro',
                applies: true,
                icd: 'MavuikaFlamestrider',
                nightsoul: true,
                label: `Flamestrider N${i + 1}`,
              })
              // (each Flamestrider hit costs 1 Nightsoul point)
              ctx.at(d, (c2) => consume(c2, s, 1))
            },
            ctx
          )
          s.savedNormal = ctx.normalSequence(bikeNormals.length, 0)
          return joined(ctx, startDelays(string, 0, 0), count - presses, onFoot)
        }
        return onFoot(ctx, count)
      }
      case 'charged': {
        if (flame) {
          const recastLeft = s.recastCdEnd - ctx.now
          const skipped = ['normal', 'charged', 'dash', 'burst'].includes(
            previous?.kind ?? ''
          )
            ? 15
            : previous?.kind === 'skill' && recastLeft > 0
              ? recastLeft > 45
                ? 13
                : 15
              : previous?.kind === 'plunge'
                ? 13
                : 0
          // (another Charged Attack goes on with a spin whose finisher hasn't landed: gcsim)
          const on = previous?.kind === 'charged' ? spin : undefined
          const count = action.spins ?? 1
          const timing = bikeChargeTiming(ctx.target, {
            at: on?.last ?? skipped,
            spinning: !!on,
            count,
            final: action.final,
            left: spinLeft(ctx, s),
          })
          if (!timing)
            return {
              frames: 0,
              failed:
                'Mavuika: the target is outside the Flamestrider spin hitbox.',
            }
          const { hits, last, finisher, final, normal } = timing
          const token = ++s.chargeToken
          // "F" commits to the finisher, and so does running out of Nightsoul
          const committed = !!action.final || hits.length < count
          s.spin = committed
            ? undefined
            : { from: on?.from ?? ctx.now - skipped, last }
          s.spinUntil = clock(ctx) + finisher
          for (const hit of hits)
            hitAt(ctx, s, hit, {
              path: ['skill', 'chargedCyclicDmg'],
              tag: 'charged',
              element: 'pyro',
              nightsoul: true,
              applies: true,
              icd: 'MavuikaFlamestrider',
              label: 'Flamestrider Charged Attack (Cyclic)',
            })
          ctx.at(final, (c) => {
            if (token !== s.chargeToken || c.onField !== 'Mavuika' || !s.bike)
              return
            s.spin = undefined
            hitAt(c, s, 0, {
              path: ['skill', 'chargedFinalDmg'],
              tag: 'charged',
              element: 'pyro',
              nightsoul: true,
              applies: true,
              icd: 'MavuikaFlamestrider',
              blunt: true,
              poiseDamage: 120,
              label: 'Flamestrider Charged Attack (Final)',
            })
            c.hit(0, {
              path: ['_marker', 'hitlag'],
              tag: 'other',
              element: 'physical',
              animationPause: BIKE_FINISHER_HITLAG,
              label: 'Flamestrider finisher hitlag',
            })
          })
          const cancel = committed
            ? final + BIKE_FINISHER_HITLAG
            : hits[count - 1]
          return {
            frames: normal,
            framesInto: {
              normal,
              charged: committed ? normal : cancel,
              skill: cancel,
              burst: cancel,
              dash: cancel,
              jump: cancel,
              swap: cancel,
              wait: committed ? final : cancel,
            },
            // (a windup that isn't skipped starts as a Normal Attack: gcsim)
            ...(!on &&
              skipped < 15 && {
                normalStarts: [
                  {
                    offset: 0,
                    index: SPECIAL_NORMAL,
                    length: 1,
                    delays: [0, 0],
                  },
                ],
              }),
          }
        }
        hitAt(ctx, s, 79, {
          path: ['charged', 'finalDmg'],
          tag: 'charged',
          element: 'physical',
          applies: true,
          icd: 'normal',
          label: 'Charged Attack',
        })
        // the hit pauses her 13 frames (0.15 s halt + the 3.6-frame defense halt); a following
        // wait starts at the hit (gcsim's CanQueueAfter)
        return pausedBy(
          ctx,
          {
            frames: 99,
            framesInto: {
              normal: 98,
              charged: 98,
              skill: 98,
              dash: 79,
              jump: 79,
              wait: 79,
            },
          },
          { hitmarks: [79], hitlag: [13] }
        )
      }
      case 'skill': {
        // Skill recast (gcsim skill[recast=1]): switches Ring <-> Flamestrider during Nightsoul's
        // Blessing while E is on its 15 s cooldown (60-frame recast CD, no hit or particles).
        if (
          !action.hold &&
          s.blessing &&
          ctx.cooldownReadyAt('skill') > ctx.now
        ) {
          s.recastCdEnd = ctx.now + SKILL_RECAST_CD
          const recastCooldown = {
            key: 'skillRecast',
            frames: SKILL_RECAST_CD,
          }
          if (!s.bike) {
            enterBike(ctx, s)
            consUpdate(ctx, s)
            return {
              cooldown: recastCooldown,
              frames: 24,
              framesInto: {
                normal: 13,
                charged: 13,
                skill: 13,
                burst: 13,
                dash: 12,
                jump: 13,
                swap: 24,
              },
            }
          }
          enterRing(ctx, s)
          consUpdate(ctx, s)
          return {
            cooldown: recastCooldown,
            frames: 38,
            framesInto: {
              normal: 27,
              charged: 28,
              skill: 28,
              burst: 28,
              dash: 37,
              jump: 38,
              swap: 24,
            },
          }
        }
        const cooldown = { key: 'skill', frames: 15 * 60, delay: 18 }
        s.skillReadyAt = ctx.now + 18 + 15 * 60
        ctx.at(19, (c2) => {
          s.skillReadyAt = c2.cooldownReadyAt('skill')
        })
        particleMarker(ctx, 16, 'The Named Moment particles')
        const skillHit: MavHit = {
          path: ['skill', 'skillDmg'],
          tag: 'skill',
          element: 'pyro',
          applies: true,
          icd: 'none',
          nightsoul: true,
          ...((flame || action.hold) && { blunt: true, poiseDamage: 75 }),
          label: flame ? 'The Named Moment (Flamestrider)' : 'The Named Moment',
        }
        if (flame) {
          // in Flamestrider form, E refreshes the form (press or hold)
          hitAt(ctx, s, 16, skillHit)
          gainPoints(ctx, s, maxPoints(cons))
          s.recastCdEnd = ctx.now + SKILL_RECAST_CD
          ctx.setCooldown('skillRecast', SKILL_RECAST_CD)
          return {
            cooldown,
            frames: 39,
            framesInto: {
              normal: 27,
              charged: 27,
              burst: 27,
              dash: 25,
              jump: 27,
              swap: 24,
            },
          }
        }
        if (action.hold) {
          enterBike(ctx, s)
          hitAt(ctx, s, 16, skillHit)
          gainPoints(ctx, s, maxPoints(cons))
          consUpdate(ctx, s)
          s.recastCdEnd = ctx.now + 24 + SKILL_RECAST_CD
          ctx.at(24, (c2) => c2.setCooldown('skillRecast', SKILL_RECAST_CD))
          return {
            cooldown,
            frames: 43,
            framesInto: { dash: 42, jump: 42, swap: 34 },
          }
        }
        enterRing(ctx, s)
        hitAt(ctx, s, 16, skillHit)
        gainPoints(ctx, s, maxPoints(cons))
        consUpdate(ctx, s)
        return {
          cooldown,
          frames: 28,
          framesInto: {
            normal: 18,
            charged: 19,
            skill: 19,
            burst: 18,
            swap: 24,
          },
        }
      }
      case 'burst': {
        if (s.spirit < BURST_SPIRIT)
          return {
            frames: 0,
            failed: `Mavuika: not enough Fighting Spirit (${Math.floor(s.spirit)}/${BURST_SPIRIT})`,
          }
        s.burstStacks = s.spirit
        s.spirit = 0
        s.burstStart = clock(ctx) + BURST_BUFF_START
        s.burstEnd = s.burstStart + BURST_BUFF
        // A4 buffs the active party member for 20 seconds, independently of the
        // seven-second Crucible window that adds flat damage to Mavuika's attacks.
        // (states, so a burst within 20 s of the last one replaces its buff instead of overlapping)
        const a4 = ++s.a4Token
        const spirit = burstState(s.burstStacks)
        for (let second = 0; second <= 20; second++)
          ctx.atCharacter('Mavuika', BURST_BUFF_START + second * 60, (c2) => {
            if (s.a4Token !== a4) return
            const on = second < 20
            c2.state('Mavuika', ['Mavuika', 'a4Spirit'], on ? spirit : '')
            c2.state(
              'Mavuika',
              ['Mavuika', 'a4TimeSinceBurst'],
              on ? String(second) : ''
            )
          })
        enterBike(ctx, s)
        ctx.at(87, (c2) => gainPoints(c2, s, 10))
        hitAt(ctx, s, 106, {
          path: ['burst', 'skillDmg'],
          blunt: true,
          poiseDamage: 150,
          tag: 'burst',
          element: 'pyro',
          applies: true,
          durability: 25,
          icd: 'none',
          nightsoul: true,
          label: 'Sunfell Slice',
        })
        return {
          cooldown: { key: 'burst', frames: 18 * 60 },
          frames: 141,
          framesInto: {
            normal: 116,
            charged: 116,
            skill: 116,
            dash: 116,
            jump: 116,
            swap: 116,
          },
        }
      }
      case 'plunge': {
        if (flame && previous?.kind === 'jump') {
          // Flamestrider plunge (after its jump): the impact
          hitAt(ctx, s, 41, {
            path: ['skill', 'plungeDmg'],
            tag: 'plunge',
            element: 'pyro',
            applies: true,
            icd: 'MavuikaFlamestrider',
            nightsoul: true,
            label: 'Flamestrider Plunge (impact)',
          })
          return {
            frames: 77,
            framesInto: {
              normal: 60,
              charged: 60,
              skill: 41,
              burst: 61,
              dash: 41,
              jump: 76,
              swap: 75,
            },
          }
        }
        hitAt(ctx, s, 37, {
          path: ['plunging', 'low'],
          tag: 'plunge',
          element: 'physical',
          applies: true,
          icd: 'none',
          label: 'Low Plunge',
        })
        return {
          frames: 80,
          framesInto: {
            normal: 51,
            charged: 52,
            skill: 37,
            burst: 51,
            dash: 37,
            swap: 62,
          },
        }
      }
      case 'dash': {
        if (flame) {
          // Flamestrider Sprint: a hit 6 frames in, and 10 Nightsoul points.
          // After the spin's first hit or the finisher, the next Charged Attack cancels it at that
          // hit (gcsim's dash[charge_cancel=1]). A dash after a later hit falls into the lockout
          // 79 to 87 f into a turn (the second hit is at 76), and takes its ordinary 20 f.
          const early =
            previous?.kind === 'charged' && (!spin || spin.last <= SPIN)
          hitAt(ctx, s, 6, {
            path: ['skill', 'sprintDmg'],
            blunt: true,
            poiseDamage: 75,
            tag: 'other',
            element: 'pyro',
            applies: true,
            icd: 'MavuikaFlamestrider',
            nightsoul: true,
            label: 'Flamestrider Sprint',
          })
          // (game files: the sprint keeps the Normal Attack combo it comes from; gcsim means to)
          if (previous?.kind !== 'normal') s.savedNormal = 0
          consume(ctx, s, 10)
          return {
            frames: 24,
            framesInto: {
              charged: early ? 6 : 20,
              normal: 18,
              skill: 20,
              burst: 20,
              jump: 6,
              swap: 6,
            },
          }
        }
        // (Ring form: the Lady dash)
        return { frames: 22, framesInto: { jump: 3 } }
      }
      case 'jump':
        // Flamestrider jump (its plunge is available after it); Ring form: the Lady jump
        // (gcsim's bikeJumpFrames: 42, its low plunge at 16)
        if (flame) return { frames: 42, framesInto: { plunge: 16 } }
        return templateJump('lady', 'claymore', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
  onHit(ctx, s: MavuikaState, hit) {
    const cons = ctx.constellation('Mavuika')
    s.cons = cons
    settle(s, clock(ctx), cons)
    // Fighting Spirit: any member's normal attack hit gives 1.5 (0.1 s ICD)
    if (hit.tag === 'normal' && hit.t >= s.naIcd) {
      s.naIcd = hit.t + 6
      s.spirit = Math.min(MAX_SPIRIT, s.spirit + 1.5 * spiritMul(cons))
      s.lastGain = clock(ctx)
    }
    consUpdate(ctx, s)
  },
  onHitlag(_ctx, s: MavuikaState, frames) {
    s.lag += frames
  },
  onSwapOut(ctx, s: MavuikaState) {
    // a swap ends the burst's buff, cancels any pending CA finisher, and resets her last normal
    const cons = ctx.constellation('Mavuika')
    s.cons = cons
    settle(s, clock(ctx), cons)
    s.savedNormal = 0
    s.chargeToken++
    s.spin = undefined
    s.spinUntil = Math.min(s.spinUntil, clock(ctx))
    s.burstEnd = Math.min(s.burstEnd, clock(ctx))
    s.burstStart = Math.min(s.burstStart, s.burstEnd)
    // leaving the field on the Flamestrider turns it back into the Ring (gcsim's onExitField:
    // exitBike), which then follows the active member
    if (s.bike && s.blessing) enterRing(ctx, s)
    consUpdate(ctx, s)
  },
})
