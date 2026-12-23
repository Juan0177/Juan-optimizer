import type { ActionResult, SimContext } from '../types'
import { defineKit, SPECIAL_NORMAL } from '../types'
import {
  flatEnergy,
  GCSIM,
  joined,
  type NormalHit,
  normalString,
  templateJump,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/mualani, main as of 2026-11-10. */

type Into = NonNullable<ActionResult['framesInto']>

/** Nightsoul's Blessing: points drain 1 per 6 frames while it is on, and it ends at 0 */
const DRAIN = 6
const POINTS_MAX = 60
/** A4 Wavechaser's Exploits: 20 s */
const A4_DURATION = 20 * 60

interface MualaniState {
  /** Nightsoul's Blessing is on */
  blessing: boolean
  /** Its points as of frame `at` */
  points: number
  at: number
  /** The points to come from the Puffers of bites played already, in order */
  gains: { t: number; points: number }[]
  /** Wave Momentum stacks (0-3) */
  momentum: number
  /** Frame the next Wave Momentum stack may come (0.7 s ICD on the enemy) */
  momentumIcd: number
  /** A1: bites of this blessing that gave points (the first two) */
  a1Count: number
  /** C1: the first Surging Bite of this blessing has its bonus */
  c1Done: boolean
  a4Stacks: number
  /** A4's stacks expire at this frame */
  a4End: number
}

/** Outside the blessing: N1..N3 (the string ends at N3) */
const mualaniNormals: NormalHit[] = [
  {
    hitmarks: [11],
    toNormal: 23,
    toCharged: 22,
    toAbil: 13,
    into: { burst: 11, dash: 12, swap: 11 },
    frames: 33,
  },
  {
    hitmarks: [9],
    toNormal: 22,
    toCharged: 24,
    toAbil: 11,
    into: { dash: 10, jump: 10, swap: 8 },
    frames: 32,
  },
  {
    hitmarks: [31],
    toNormal: 54,
    toCharged: 52,
    toAbil: 32,
    into: { burst: 33, jump: 34, wait: 31 },
    frames: 67,
  },
]

/** Sharky's Bite at Wave Momentum stacks 0-2, Surging Bite at 3: its hit, its length and its cancels */
function biteTiming(stacks: number): {
  hit: number
  frames: number
  into: Into
  /** Into a Normal Attack once the blessing is over (the bite's cooldown holds back only bites) */
  plain: number
  /** Into a walk (a wait in the blessing): gcsim's ActionWalk */
  walk: number
} {
  // the bite starts a 1.8 s Sharky's Bite cooldown at its hit, which sets the next normal: hit + 108
  return stacks >= 3
    ? {
        hit: 42,
        frames: 258,
        into: {
          normal: 150,
          skill: 79,
          burst: 82,
          dash: 78,
          jump: 81,
          swap: 258,
        },
        plain: 144,
        walk: 81,
      }
    : {
        hit: 7,
        frames: 215,
        into: {
          normal: 115,
          skill: 39,
          burst: 40,
          dash: 40,
          jump: 40,
          swap: 215,
        },
        plain: 109,
        walk: 39,
      }
}

/** Bring the blessing's points up to frame `t` */
function settle(s: MualaniState, t: number) {
  if (!s.blessing) return
  for (const gain of [...s.gains, { t, points: 0 }]) {
    if (gain.t > t) break
    s.points -= Math.max(0, gain.t - s.at) / DRAIN
    s.at = Math.max(s.at, gain.t)
    if (s.points <= 0) return endBlessing(s)
    s.points = Math.min(POINTS_MAX, s.points + gain.points)
  }
  s.gains = s.gains.filter((gain) => gain.t > t)
}

/** Whether the blessing still runs at frame `t` */
function surfing(state: MualaniState, t: number) {
  const s = { ...state }
  settle(s, t)
  return s.blessing
}

function endBlessing(s: MualaniState) {
  s.blessing = false
  s.points = 0
  s.momentum = 0
  s.gains = []
}

/** The frame the blessing's points run out */
function blessingEnd(s: MualaniState) {
  let { at, points } = s
  for (const gain of s.gains) {
    const left = points - (gain.t - at) / DRAIN
    if (left <= 0) break
    at = gain.t
    points = Math.min(POINTS_MAX, left + gain.points)
  }
  return Math.ceil(at + points * DRAIN - 1e-6)
}

/**
 * The 6 s Skill cooldown a blessing leaves: it starts when the blessing ends, which is when its
 * points run out or (approximated) when Mualani swaps out right after this action (`swapAt`)
 */
function skillCd(s: MualaniState, now: number, swapAt: number) {
  const end = Math.min(blessingEnd(s), now + swapAt)
  return { key: 'skill', frames: end + 6 * 60 - now }
}

/**
 * The blessing's actions move that cooldown's start (to when the blessing now ends): it is set
 * again, not spent again (a returned `cooldown` would queue one more 6 s+ cooldown each time)
 */
function resetSkillCd(ctx: SimContext, cd: { key: string; frames: number }) {
  ctx.setCooldown(cd.key, cd.frames)
}

/** Frames between two stacks of Wave Momentum (0.7 s; counted: 42 or 43) */
const MOMENTUM = 43
/** Wave Momentum: while she surfs (dash, jump in the blessing), +1 stack per 0.7 s, max 3 */
function surf(s: MualaniState, from: number, to: number) {
  let t = from
  while (t < to) {
    t = Math.max(t, s.momentumIcd)
    if (t >= to) break
    s.momentum = Math.min(3, s.momentum + 1)
    s.momentumIcd = t + MOMENTUM
  }
}

interface Bite {
  start: number
  stacks: number
  /** A1: the Puffer its hit creates, picked up at this frame */
  puffer?: number
}

/**
 * The bites of a string of `count` presses started now, for as long as the blessing lasts, and her
 * state after them.
 * A1: a Surging Bite's hit creates a Puffer (at most 2 per blessing), picked up 20 frames later for
 * 20 points (gcsim gives one to any bite; the game text, only to Surging Bites). C2: the pickup also
 * gives +1 Wave Momentum, and the second one 12 more points over 2 s.
 */
function planBites(
  ctx: SimContext,
  state: MualaniState,
  count: number
): { after: MualaniState; bites: Bite[] } {
  const c2 = ctx.constellation('Mualani') >= 2
  const s = { ...state, gains: [...state.gains] }
  const bites: Bite[] = []
  let start = 0
  while (
    bites.length < count &&
    (!bites.length || ctx.now + start < blessingEnd(s))
  ) {
    const bite: Bite = { start, stacks: s.momentum }
    const { hit, into } = biteTiming(bite.stacks)
    s.momentum = 0 // spent at the bite's hit
    if (bite.stacks >= 3 && s.a1Count < 2) {
      s.a1Count++
      const t = start + hit + 20
      if (ctx.now + t < blessingEnd(s)) {
        bite.puffer = t
        s.gains.push({ t: ctx.now + t, points: 20 })
        if (c2) {
          s.momentum = 1
          if (s.a1Count === 2)
            for (let k = 1; k <= 12; k++)
              s.gains.push({ t: ctx.now + t + 10 * k, points: 1 })
        }
      }
    }
    bites.push(bite)
    start += into.normal!
  }
  return { after: s, bites }
}

/** In the blessing a normal attack is a Sharky's Bite, one per press of the string while it lasts */
function sharkyBites(
  ctx: SimContext,
  s: MualaniState,
  count: number
): ActionResult {
  // a bite resets the normal combo (gcsim's sharkBite sets NormalCounter = 0)
  ctx.normalSequence(1, 1)
  const c = ctx.constellation('Mualani')
  const { after, bites } = planBites(ctx, s, count)
  Object.assign(s, after)
  for (const { start, stacks, puffer } of bites) {
    const surging = stacks >= 3
    // C1: +66% Max HP on the first Surging Bite of a blessing (C6: on every one)
    const c1 = surging && c >= 1 && (!s.c1Done || c >= 6)
    if (c1) s.c1Done = true
    ctx.queueFrom(start)
    ctx.hit(start + biteTiming(stacks).hit, {
      path: c1
        ? ['constellation1', 'surgingDmg']
        : [
            'skill',
            ['basicDmg', 'stack1Dmg', 'stack2Dmg', 'surgingDmg'][stacks],
          ],
      tag: 'normal',
      element: 'hydro',
      applies: true,
      nightsoul: true,
      label: surging
        ? `Sharky's Surging Bite${c1 ? ' (C1)' : ''}`
        : stacks
          ? `Sharky's Bite (${stacks} momentum)`
          : "Sharky's Bite",
    })
    // C4: 8 Energy with each Puffer
    if (c >= 4 && puffer !== undefined) flatEnergy(ctx, puffer, 8, 'Mualani C4')
  }
  const { start, stacks } = bites[bites.length - 1]
  const last = biteTiming(stacks)
  const end = blessingEnd(s)
  resetSkillCd(ctx, skillCd(s, ctx.now, start + last.frames))
  // (a plain Normal Attack does not wait for the bite's cooldown)
  const normal = Math.max(
    last.plain,
    Math.min(last.into.normal!, end - ctx.now - start)
  )
  return {
    // (a bite sets off attacks that follow Normal Attacks only once)
    normalStarts: bites.map((bite) => ({
      offset: bite.start,
      index: SPECIAL_NORMAL,
      length: 60,
      delays: bite.stacks >= 3 ? [44, 37] : [11, 9],
    })),
    frames: start + last.frames,
    framesInto: Object.fromEntries(
      Object.entries({ ...last.into, normal }).map(([k, v]) => [k, start + v])
    ),
    ...(end > ctx.now + start && { walkFrames: start + last.walk }),
  }
}

export const kit = defineKit({
  characterKey: 'Mualani',
  element: 'hydro',
  gcsimFields: { momentum: (_ctx, s: MualaniState) => s.momentum },
  source: `${GCSIM}/mualani`,
  nightsoul(ctx, state: MualaniState) {
    const s = { ...state }
    settle(s, ctx.now)
    return { active: s.blessing, points: s.points, max: POINTS_MAX }
  },
  onNightsoulBurst(ctx, s: MualaniState) {
    // A4 Wavechaser's Exploits: +1 stack (max 3) per party Nightsoul Burst, lasting 20 s
    s.a4Stacks = Math.min(3, (ctx.now < s.a4End ? s.a4Stacks : 0) + 1)
    s.a4End = ctx.now + A4_DURATION
  },
  meters: (_ctx, s: MualaniState) => [
    {
      name: 'Wave Momentum',
      value: s.blessing ? s.momentum : 0,
      max: 3,
      about:
        "While she surfs in Nightsoul's Blessing: +1 every 0.7 s (3 at most); her Sharky's Bite spends it all.",
    },
  ],
  init: (): MualaniState => ({
    blessing: false,
    points: 0,
    at: 0,
    gains: [],
    momentum: 0,
    momentumIcd: -1e9,
    a1Count: 0,
    c1Done: false,
    a4Stacks: 0,
    a4End: -1,
  }),
  // In the blessing she surfs on Sharky: her normal attacks are Sharky's Bites (a Surging Bite at
  // 3 Wave Momentum: its own frames), E ends the blessing, and dash and jump are surfing moves
  variant(ctx, state: MualaniState, action) {
    const s = { ...state }
    settle(s, ctx.now)
    if (!s.blessing) return undefined
    const mode = "Nightsoul's Blessing"
    switch (action.kind) {
      case 'normal':
        return planBites(ctx, s, action.count ?? 1).bites.at(-1)!.stacks >= 3
          ? { key: 'surging', label: "Sharky's Surging Bite", mode }
          : { key: 'sharky', label: "Sharky's Bite", mode }
      case 'skill':
        return { key: 'sharky', label: "End Nightsoul's Blessing", mode }
      case 'dash':
        return { key: 'sharky', label: 'Sharky Surfing Dash', mode }
      case 'jump':
        return { key: 'sharky', label: 'Sharky Surfing Jump', mode }
      default:
        return undefined
    }
  },
  staminaCost: (ctx, s: MualaniState, action) =>
    surfing(s, ctx.now) && action.kind === 'dash' ? 0 : undefined,
  freeDash: (ctx, s: MualaniState) => surfing(s, ctx.now),
  act(ctx, s: MualaniState, action, previous) {
    settle(s, ctx.now)
    switch (action.kind) {
      case 'normal': {
        const count = action.count ?? 1
        const plain = (c: SimContext, n: number) =>
          normalString(
            mualaniNormals,
            n,
            (i, d) =>
              c.hit(d, {
                path: ['normal', `${i}`],
                tag: 'normal',
                element: 'hydro',
                applies: true,
                icd: 'normal',
                label: `N${i + 1}`,
              }),
            c
          )
        if (!s.blessing) return plain(ctx, count)
        const bites = sharkyBites(ctx, s, count)
        return joined(ctx, bites, count - bites.normalStarts!.length, plain)
      }
      case 'charged': {
        if (s.blessing)
          return {
            frames: 0,
            failed: "Mualani: no Charged Attack during Nightsoul's Blessing",
          }
        // a windup (13 frames) out of idle (after a wait), a dash, a jump or a swap; otherwise it
        // is rolled into the previous action's cancel (gcsim's CurrentState check)
        const w =
          previous === undefined ||
          previous.kind === 'dash' ||
          previous.kind === 'jump' ||
          previous.kind === 'wait'
            ? 13
            : 0
        ctx.frameTrace?.windups.push({ at: 0, frames: w })
        ctx.hit(71 + w, {
          path: ['charged', 'dmg'],
          tag: 'charged',
          element: 'hydro',
          applies: true,
          label: 'Charged Attack',
        })
        return {
          frames: w + 100,
          framesInto: {
            normal: w + 73,
            charged: w + 85,
            skill: w + 72,
            burst: w + 73,
            dash: w + 72,
            jump: w + 73,
            swap: w + 71,
          },
        }
      }
      case 'skill': {
        if (s.blessing) {
          // E in the blessing ends it: the 6 s Skill cooldown starts now
          endBlessing(s)
          resetSkillCd(ctx, { key: 'skill', frames: 6 * 60 })
          return {
            frames: 17,
            framesInto: { normal: 7, burst: 4, dash: 13, jump: 12, swap: 11 },
          }
        }
        // E starts the blessing with 60 points, 2 frames after the cast (C2: 2 Wave Momentum)
        s.blessing = true
        s.points = POINTS_MAX
        s.at = ctx.now + 2
        s.momentum = ctx.constellation('Mualani') >= 2 ? 2 : 0
        s.a1Count = 0
        s.c1Done = false
        ctx.note(
          'Mualani: single target; the surfing enemy is assumed in front of her.'
        )
        return {
          frames: 69,
          framesInto: { normal: 5, burst: 6, dash: 15, jump: 18, swap: 65 },
          // (a wait after it is her walking on Sharky: gcsim's walk cancel)
          walkFrames: 19,
          cooldown: skillCd(s, ctx.now, 65),
        }
      }
      case 'burst': {
        // (cast in the blessing, a wait after it is a walk on Sharky: gcsim's walk cancel, 167)
        const walking = s.blessing
        // Boomsharka-laka: 108 frames to the launch, then 70 frames of travel
        ctx.hit(178, {
          path: ['burst', 'dmg'],
          tag: 'burst',
          element: 'hydro',
          applies: true,
          durability: 25,
          nightsoul: true,
          label: 'Boomsharka-laka',
          snapshotDelay: 108,
          states: [
            {
              owner: 'Mualani',
              path: ['Mualani', 'a4Stacks'],
              value: s.a4Stacks && ctx.now < s.a4End ? `${s.a4Stacks}` : '',
            },
          ],
        })
        s.a4Stacks = 0
        return {
          cooldown: { key: 'burst', frames: 15 * 60 },
          frames: 180,
          framesInto: {
            normal: 167,
            skill: 166,
            dash: 167,
            jump: 167,
            swap: 108,
            walk: 167,
            wait: 108,
          },
          ...(walking && { walkFrames: 167 }),
        }
      }
      case 'dash': {
        if (!s.blessing)
          // template dash (Girl body): 20 frames, 4 into a jump
          return { frames: 20, framesInto: { jump: 4 } }
        // in the blessing: 10 points and 24 frames of surfing
        s.points -= 10
        const framesInto = { normal: 3, skill: 2, burst: 4, jump: 2, swap: 1 }
        if (s.points <= 0) {
          endBlessing(s)
          resetSkillCd(ctx, { key: 'skill', frames: 6 * 60 })
          return { frames: 24, framesInto }
        }
        surf(s, ctx.now, ctx.now + 24)
        resetSkillCd(ctx, skillCd(s, ctx.now, 1))
        return { frames: 24, framesInto, walkFrames: 3 }
      }
      case 'jump': {
        if (!s.blessing)
          // template jump (Girl body): 31 frames, 34 after a dash
          return templateJump('girl', 'catalyst', previous, ctx)
        // in the blessing: 14 points after a dash, else 2, and 54 frames of surfing
        s.points -= previous?.kind === 'dash' ? 14 : 2
        const framesInto = {
          normal: 4,
          burst: 50,
          dash: 49,
          jump: 50,
          swap: 48,
        }
        if (s.points <= 0) {
          endBlessing(s)
          resetSkillCd(ctx, { key: 'skill', frames: 6 * 60 })
          return { frames: 54, framesInto }
        }
        surf(s, ctx.now, ctx.now + 54)
        resetSkillCd(ctx, skillCd(s, ctx.now, 48))
        return { frames: 54, framesInto, walkFrames: 47 }
      }
      case 'plunge':
        // gcsim has no plunge frames for Mualani (no plunge.go): not modelled
        ctx.note('Mualani: plunge is not modelled (no plunge frames in gcsim)')
        return { frames: 30 }
      default:
        return { frames: 30 }
    }
  },
  // gcsim: walking (as dashing and jumping) in the blessing surfs, +1 Wave Momentum per 0.7 s (its
  // walk[f=…]). The writer has no walk: a wait in the blessing is her walking on Sharky.
  onWait(ctx, s: MualaniState, frames) {
    settle(s, ctx.now)
    if (!s.blessing) return
    surf(s, ctx.now, Math.min(ctx.now + frames, blessingEnd(s)))
    resetSkillCd(ctx, skillCd(s, ctx.now, frames))
  },
  onSwapOut(ctx, s: MualaniState) {
    // swapping out ends the blessing (its 6 s Skill cooldown is set by the last action)
    settle(s, ctx.now)
    endBlessing(s)
  },
  // Skill (E) waits its cooldown only outside the blessing, where E cancels it; burst always waits
  cooldownKey: (s: MualaniState, action, now) =>
    action.kind === 'skill' && !(s.blessing && now < blessingEnd(s))
      ? 'skill'
      : action.kind === 'burst'
        ? 'burst'
        : undefined,
})
