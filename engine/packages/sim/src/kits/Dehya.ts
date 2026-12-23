import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ActionResult, SimContext } from '../types'
import { defineKit } from '../types'
import {
  flatEnergy,
  GCSIM,
  joined,
  type NormalHit,
  normalString,
  templateJump,
  turretParticles,
  withHitlag,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/dehya, main as of 2026-11-10. */

const dehyaNormals: NormalHit[] = [
  {
    hitmarks: [22],
    hitlag: [9],
    toNormal: 31,
    toCharged: 31,
    toAbil: 22,
    frames: 31,
  },
  {
    hitmarks: [26],
    hitlag: [10],
    toNormal: 34,
    toCharged: 34,
    toAbil: 26,
    frames: 34,
  },
  {
    hitmarks: [26],
    hitlag: [9],
    toNormal: 43,
    toCharged: 43,
    toAbil: 26,
    frames: 43,
  },
  {
    hitmarks: [41],
    hitlag: [11],
    toNormal: 85,
    toCharged: 85,
    toAbil: 41,
    frames: 85,
  },
]

/** Flame-Mane's Fist hitmarks while the burst is on (the first ones; the last one repeats) */
const punchHitmarks = [
  30, 30, 28, 27, 27, 27, 27, 27, 27, 27, 27, 27, 27, 27, 27,
]

/** Incineration Drive lands 46 frames after its press, or after the last Fist without one */
const driveHitmark = 46
const driveFrames = {
  frames: 76,
  framesInto: { skill: 71, dash: 73, jump: 73, swap: driveHitmark },
}

/** Blazing Lioness, on her clock */
interface Lioness {
  /** Its 4.1 s end (each C6 crit adds 0.5 s) */
  until: number
  /** C6: Fist crits so far (max 4), the 0.2 s ICD, and CRIT Rate accumulated */
  crits: number
  critReady: number
  critChance: number
}

interface FieldState {
  /** Frames the Fiery Sanctum is placed [start, end) */
  start: number
  end: number
}

interface DehyaState {
  /** The Fiery Sanctum on the field (undefined: none, or being picked up) */
  field?: FieldState
  /** Ranging Flame (the recast) has been used since Molten Inferno */
  recast: boolean
  /** The field's DoT ICD (2.5 s) ends (frame) */
  dotUntil: number
  /** The duration (and the ICD left) of a field picked up for the burst, placed again after the kick */
  saved?: { dur: number; icd: number }
  burst: Lioness
  /** The burst or its kick is on (its cooldown and the skill then have no wait) */
  bursting: boolean
  /** The kick after the last Fist lands (her clock): a press before that makes it start then */
  driveAt: number
  /** Token of the auto punch chain: a newer punch or swap invalidates the older chain */
  chain: number
  /** Punches of the burst so far (the hitmark steps down through `punchHitmarks`) */
  punches: number
  /** Dash in the burst: a jump until then is the Incineration Drive kick (17 frames) */
  kickWindowUntil: number
  /** The field's stat snapshot (taken when it is placed; gcsim's skillSnapshot) */
  snap?: { t: number; onField: CharacterKey }
  /** C4: the heal/energy ICD (0.2 s, Dehya's clock) */
  c4Ready: number
  /** A4's 20 s cooldown ends (her clock) */
  a4Ready: number
}

const NO_BURST: Lioness = { until: -1, crits: 0, critReady: -1, critChance: 0 }

/** Her own clock: hitlag holds it */
const clock = (ctx: SimContext) => ctx.characterFrame('Dehya')

const inBurst = (ctx: SimContext, s: DehyaState) => clock(ctx) <= s.burst.until

/** The last Fist has landed and the kick after it has not */
const driving = (ctx: SimContext, s: DehyaState) => clock(ctx) < s.driveAt

/**
 * A4: below 40% HP she heals 20% of her Max HP, then 6% every 2 s for 10 s (on her clock), once per
 * 20 s (kqmsim dehya/asc.go: checked as she loses HP; starting below 40% counts)
 */
function a4(ctx: SimContext, s: DehyaState) {
  if (clock(ctx) < s.a4Ready) return
  s.a4Ready = clock(ctx) + 1200
  const heal = (c: SimContext, node: string) =>
    c.hit(0, {
      characterKey: 'Dehya',
      path: ['_heal', 'passive2', node],
      tag: 'other',
      element: 'pyro',
      healTargets: ['Dehya'],
      label: 'Stalwart and True (A4 Heal)',
    })
  heal(ctx, 'initialHeal')
  for (let k = 1; k <= 5; k++)
    ctx.atCharacter('Dehya', 120 * k, (c) => heal(c, 'dotHeal'))
}

/** The offensive stats a gcsim snapshot fixes (statSnapshots at `snap`) */
const snapshotStats = (snap: { t: number; onField: CharacterKey }) =>
  (
    [
      'atk',
      'hp',
      'eleMas',
      'critRate_',
      'critDMG_',
      'all_dmg_',
      'pyro_dmg_',
      'skill_dmg_',
    ] as const
  ).map((stat) => ({ stat, path: ['total', stat], ...snap }))

/** C4: a Fist or the kick restores 2.5% Max HP (and 1.5 Energy), once every 0.2 s */
function c4Heal(c: SimContext, s: DehyaState) {
  if (c.constellation('Dehya') < 4) return
  const now = clock(c)
  if (now <= s.c4Ready) return
  s.c4Ready = now + 12
  c.hit(0, {
    characterKey: 'Dehya',
    path: ['_heal', 'constellation4', 'heal'],
    tag: 'other',
    element: 'pyro',
    healTargets: ['Dehya'],
    label: 'An Oath Abiding (C4 heal)',
  })
  flatEnergy(c, 0, 1.5, 'Dehya C4', { owner: 'Dehya' })
}

/** C6 state on a Leonine Bite hit: the CRIT DMG stacks so far */
const c6State = (c: SimContext, s: DehyaState) =>
  c.constellation('Dehya') >= 6
    ? {
        states: [
          {
            owner: 'Dehya' as const,
            path: ['Dehya', 'c6CritStacks'],
            value: s.burst.crits ? `${s.burst.crits}` : '',
          },
        ],
      }
    : {}

/** Places the Fiery Sanctum on the field for `dur` frames from now */
function placeField(c: SimContext, s: DehyaState, dur: number) {
  const end = c.now + dur
  s.field = { start: c.now, end }
  s.snap = { t: c.now, onField: c.onField }
  // (a status: active through its expiry frame)
  c.at(dur + 1, () => {
    if (s.field?.end === end) s.field = undefined
  })
}

/** The field picked up for the burst goes back down, with what its DoT's ICD had left */
function restoreField(c: SimContext, s: DehyaState) {
  if (!s.saved) return
  const { dur, icd } = s.saved
  s.saved = undefined
  s.dotUntil = c.now + icd
  placeField(c, s, dur)
}

/** Leonine Bite's CRIT Rate for C6 (without the damage evaluator's stats: a typical 65%, +10%) */
const critRate = (c: SimContext) =>
  c.constellation('Dehya') < 6
    ? 0
    : Math.max(
        0,
        Math.min(
          1,
          (c.calculate('Dehya', ['total', 'critRate_']) ?? 0.65) +
            (c.calculate('Dehya', ['total', 'burst_critRate_']) ?? 0.1)
        )
      )

/**
 * The burst after a Fist lands at frame `t`. C6: a Fist CRIT Hit (once per 0.2 s, 4 at most per
 * burst) extends it by 0.5 s and adds a 15% CRIT DMG stack. The crit is the expected one: the
 * Fists' CRIT Rate accumulated over their hits
 */
function afterFist(burst: Lioness, t: number, rate: number): Lioness {
  if (burst.crits >= 4 || t <= burst.critReady) return burst
  const critChance = burst.critChance + rate
  return critChance < 1 - 1e-9
    ? { ...burst, critChance }
    : {
        until: burst.until + 30,
        crits: burst.crits + 1,
        critReady: t + 12,
        critChance: critChance - 1,
      }
}

/** One Flame-Mane's Fist (and, once the burst is over, the Incineration Drive kick) */
function burstStep(
  c: SimContext,
  s: DehyaState,
  after = afterFist(s.burst, clock(c), critRate(c))
) {
  c.hit(0, {
    characterKey: 'Dehya',
    path: ['burst', 'fistDmg'],
    tag: 'burst',
    element: 'pyro',
    applies: true,
    icd: 'burst',
    blunt: true,
    poiseDamage: 50,
    label: "Flame-Mane's Fist",
    ...c6State(c, s),
  })
  c4Heal(c, s)
  s.burst = after
  s.punches++
  const src = ++s.chain
  // the auto punch chain: every 50 frames while the burst is on; the kick 46 frames after the last
  // (the burst status is active through its expiry frame)
  if (inBurst(c, s))
    c.at(50, (c2) => {
      if (src === s.chain && c2.onField === 'Dehya') burstStep(c2, s)
    })
  else {
    s.driveAt = clock(c) + driveHitmark
    c.at(driveHitmark, (c2) => kick(c2, s, src))
  }
}

/** The Incineration Drive kick; the field picked up for the burst goes back down 1 frame later */
function kick(c: SimContext, s: DehyaState, src: number) {
  if (src !== s.chain || c.onField !== 'Dehya') return
  s.bursting = false
  c.hit(0, {
    characterKey: 'Dehya',
    path: ['burst', 'driveDmg'],
    tag: 'burst',
    element: 'pyro',
    applies: true,
    icd: 'none',
    blunt: true,
    poiseDamage: 100,
    label: 'Incineration Drive',
    ...c6State(c, s),
  })
  c4Heal(c, s)
  c.at(1, (c2) => restoreField(c2, s))
}

/** The burst ends without its kick */
function endBurst(s: DehyaState) {
  s.burst = NO_BURST
  s.bursting = false
  s.driveAt = -1
  s.chain++
}

/** A press of Incineration Drive: it ends the burst */
function pressDrive(c: SimContext, s: DehyaState) {
  const src = ++s.chain
  s.burst = { ...s.burst, until: -1 }
  s.driveAt = -1
  c.at(driveHitmark, (c2) => kick(c2, s, src))
}

/**
 * The first of `count` presses in the burst (gcsim's UseBurstAction): Roaring Barrage while it
 * lasts, each landing as the next one starts, then Incineration Drive
 */
function burstPresses(ctx: SimContext, s: DehyaState, count: number) {
  const rate = critRate(ctx)
  const fists: { hitmark: number; after: Lioness }[] = []
  let burst = s.burst
  let t = 0
  while (fists.length < count && clock(ctx) + t <= burst.until) {
    const hitmark =
      punchHitmarks[
        Math.min(s.punches + fists.length, punchHitmarks.length - 1)
      ]
    t += hitmark
    burst = afterFist(burst, clock(ctx) + t, rate)
    fists.push({ hitmark, after: burst })
  }
  const drive = fists.length < count
  // (a press replaces the punch or the kick to come: gcsim's burstHitSrc)
  const press = (c: SimContext, k: number) => {
    const fist = fists[k]
    if (!fist) {
      if (drive) pressDrive(c, s)
      return
    }
    const src = ++s.chain
    c.at(fist.hitmark, (c2) => {
      if (src !== s.chain || c2.onField !== 'Dehya') return
      burstStep(c2, s, fist.after)
      press(c2, k + 1)
    })
  }
  press(ctx, 0)
  // (neither is a Normal Attack: gcsim gives them no Normal Attack state)
  const lead: ActionResult = { frames: t, normalStarts: [] }
  if (drive) {
    lead.frames += driveFrames.frames
    lead.framesInto = Object.fromEntries(
      Object.entries(driveFrames.framesInto).map(([k, f]) => [k, t + f])
    )
  }
  return { lead, used: fists.length + (drive ? 1 : 0) }
}

export const kit = defineKit({
  characterKey: 'Dehya',
  element: 'pyro',
  source: `${GCSIM}/dehya`,
  init: (): DehyaState => ({
    recast: false,
    dotUntil: -1,
    burst: NO_BURST,
    bursting: false,
    driveAt: -1,
    chain: 0,
    punches: 0,
    kickWindowUntil: -1,
    c4Ready: -1,
    a4Ready: -1,
  }),
  onStart(ctx, s: DehyaState) {
    if ((ctx.hpRatio('Dehya') ?? 1) < 0.4) a4(ctx, s)
  },
  onHpChange(ctx, s: DehyaState, change) {
    if (
      change.characterKey === 'Dehya' &&
      change.kind === 'drain' &&
      change.amount > 0 &&
      change.after < 0.4
    )
      a4(ctx, s)
  },
  // In Blazing Lioness her normal attack and E are Roaring Barrage, her dash can be jump-cancelled
  // and a jump in that window is Incineration Drive; with her field up, her E is Ranging Flame.
  // Each has frames of its own
  variant(ctx, s: DehyaState, action) {
    const mode = 'Blazing Lioness'
    if (inBurst(ctx, s)) {
      switch (action.kind) {
        case 'normal':
        case 'skill':
          return { key: 'lioness', label: 'Roaring Barrage', mode }
        case 'dash':
          return { key: 'lioness', label: 'Dash', mode }
        case 'jump':
          return ctx.now <= s.kickWindowUntil
            ? { key: 'lioness', label: 'Incineration Drive', mode }
            : undefined
        default:
          return undefined
      }
    }
    if (
      driving(ctx, s) &&
      (action.kind === 'normal' || action.kind === 'skill')
    )
      return { key: 'drive', label: 'Incineration Drive', mode }
    return action.kind === 'skill' && s.field && !s.recast
      ? { key: 'rangingFlame', label: 'Ranging Flame' }
      : undefined
  },
  act(ctx, s: DehyaState, action, previous) {
    const c = ctx.constellation('Dehya')
    switch (action.kind) {
      case 'normal': {
        const count = action.count ?? 1
        const plain = (c2: SimContext, n: number) =>
          normalString(
            dehyaNormals,
            n,
            (i, d) =>
              c2.hit(d, {
                path: ['normal', `${i}`],
                tag: 'normal',
                element: 'physical',
                applies: true,
                icd: 'normal',
                label: `N${i + 1}`,
              }),
            c2
          )
        if (!inBurst(ctx, s) && !driving(ctx, s)) return plain(ctx, count)
        const { lead, used } = burstPresses(ctx, s, count)
        return joined(ctx, lead, count - used, plain)
      }
      case 'charged':
        // gcsim has no charged attack for Dehya yet
        ctx.note(
          'Dehya: the charged attack is not modelled (gcsim has none yet).'
        )
        return { frames: 30 }
      case 'skill': {
        if (inBurst(ctx, s) || driving(ctx, s))
          return burstPresses(ctx, s, 1).lead
        if (s.field && !s.recast) {
          // Ranging Flame: the field is picked up now (its time left + 0.4 s, C2 +6 s) and placed
          // again 41 frames later; the DoT's ICD runs on for 40 frames plus what it had left
          const dur = s.field.end - ctx.now + 24 + (c >= 2 ? 360 : 0)
          const icdLeft = Math.max(0, s.dotUntil - ctx.now)
          s.dotUntil = ctx.now + 40 + icdLeft
          s.field = undefined
          s.recast = true
          ctx.at(41, (c2) => placeField(c2, s, dur))
          // (with the field's snapshot; a 0.02 s halt)
          ctx.hit(40, {
            characterKey: 'Dehya',
            path: ['skill', 'rangingDmg'],
            tag: 'skill',
            element: 'pyro',
            applies: true,
            icd: 'none',
            blunt: true,
            poiseDamage: 50,
            label: 'Ranging Flame',
            ...(s.snap ? { statSnapshots: snapshotStats(s.snap) } : {}),
          })
          ctx.hit(40, {
            path: ['_marker', 'hitlag'],
            tag: 'other',
            element: 'physical',
            animationPause: 2,
            label: 'Ranging Flame hitlag',
          })
          return withHitlag(
            {
              frames: 74,
              framesInto: {
                skill: 45,
                burst: 45,
                dash: 45,
                jump: 49,
                swap: 44,
              },
            },
            { hitmarks: [40], hitlag: [2] }
          )
        }
        // Molten Inferno: a new 12 s field from frame 21 (a field on the field is picked up first)
        s.field = undefined
        s.recast = false
        // (the field's DoT cannot come from the initial hit: its ICD runs to frame 21)
        s.dotUntil = ctx.now + 21
        ctx.at(21, (c2) => placeField(c2, s, 720))
        // (snapshotted at the cast)
        ctx.hit(20, {
          characterKey: 'Dehya',
          path: ['skill', 'indomitableDmg'],
          tag: 'skill',
          element: 'pyro',
          applies: true,
          icd: 'none',
          blunt: true,
          poiseDamage: 50,
          label: 'Molten Inferno',
          statSnapshots: snapshotStats({ t: ctx.now, onField: ctx.onField }),
        })
        return {
          cooldown: { key: 'skill', frames: 1200, delay: 18 },
          frames: 39,
          framesInto: { skill: 30, burst: 29, dash: 26, jump: 28, swap: 25 },
        }
      }
      case 'burst': {
        // the field is picked up (its time left + 0.4 s is kept for the kick)
        s.saved = s.field
          ? {
              dur: s.field.end - ctx.now + 24,
              icd: Math.max(0, s.dotUntil - ctx.now),
            }
          : undefined
        s.field = undefined
        s.bursting = true
        s.punches = 0
        // the first punch at frame 105, the burst status (4.1 s, C6 crits extend it) from there
        ctx.at(105, (c2) => {
          s.burst = { ...NO_BURST, until: clock(c2) + 246 }
          if (c2.onField === 'Dehya') burstStep(c2, s)
        })
        return {
          cooldown: { key: 'burst', frames: 1080, delay: 1 },
          frames: 105,
        }
      }
      case 'plunge':
        // the low plunge (gcsim's default: out of a jump)
        ctx.hit(38, {
          characterKey: 'Dehya',
          path: ['plunging', 'low'],
          tag: 'plunge',
          element: 'physical',
          applies: true,
          icd: 'none',
          label: 'Low Plunge',
        })
        return {
          frames: 80,
          framesInto: { normal: 51, skill: 51, burst: 50, dash: 38, swap: 62 },
        }
      case 'dash':
        // a Lady's dash (22 frames, also into a jump); in the burst it can be jump-cancelled
        // after 7 frames into the kick (a 17-frame window)
        if (inBurst(ctx, s)) {
          s.kickWindowUntil = ctx.now + 17
          return { frames: 22, framesInto: { jump: 7, wait: 7 } }
        }
        return { frames: 22 }
      case 'jump':
        if (inBurst(ctx, s)) {
          // a jump in the dash's window: the Incineration Drive kick
          if (ctx.now <= s.kickWindowUntil) {
            pressDrive(ctx, s)
            return driveFrames
          }
          // any other jump ends the burst (no kick), and the field goes back down now
          endBurst(s)
          restoreField(ctx, s)
        }
        return templateJump('lady', 'claymore', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
  // Molten Inferno's cooldown; Ranging Flame (the field is up) and anything during the burst have none
  cooldownKey: (s: DehyaState, action) => {
    if (action.kind === 'burst') return 'burst'
    if (action.kind !== 'skill') return undefined
    return s.bursting || (s.field !== undefined && !s.recast)
      ? undefined
      : 'skill'
  },
  onHit(ctx, s: DehyaState, hit) {
    // Fiery Sanctum: damage to an enemy inside the field (assumed inside) makes a DoT 2 frames
    // later, once per 2.5 s (an ICD status active through its expiry frame). Markers, heals and
    // zero-damage hits do not count
    const f = s.field
    if (
      !f ||
      hit.path[0].startsWith('_') ||
      hit.t < f.start ||
      hit.t > f.end ||
      hit.t <= s.dotUntil
    )
      return
    s.dotUntil = hit.t + 150
    // its particle: 1 per DoT (kqmsim skill.go, under the DoT's 2.5 s ICD)
    turretParticles(ctx, 2, 1, 'Dehya')
    if (ctx.constellation('Dehya') >= 2)
      ctx.note(
        'Dehya C2: the Fiery Sanctum DoT +50% (when the active character is hit in the field) is not modelled.'
      )
    ctx.hit(2, {
      characterKey: 'Dehya',
      path: ['skill', 'fieldDmg'],
      tag: 'skill',
      element: 'pyro',
      applies: true,
      icd: 'none',
      label: 'Fiery Sanctum (DoT)',
      // (the field's snapshot, from when it was placed)
      ...(s.snap ? { statSnapshots: snapshotStats(s.snap) } : {}),
    })
    // (deployable: a 0.02 s halt on the enemy only)
    ctx.hit(2, {
      characterKey: 'Dehya',
      path: ['_marker', 'hitlag'],
      tag: 'other',
      element: 'physical',
      animationPause: 0,
      enemyAnimationPause: 2,
      label: 'Fiery Sanctum enemy hitlag',
    })
  },
  onSwapOut(ctx, s: DehyaState) {
    // a swap ends the burst and its kick; the field picked up for it goes back down 46 frames later
    if (!inBurst(ctx, s) && !driving(ctx, s)) return
    endBurst(s)
    ctx.at(driveHitmark, (c) => restoreField(c, s))
  },
})
