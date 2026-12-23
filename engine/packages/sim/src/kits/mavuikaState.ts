import type { SimContext } from '../types'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/mavuika, main as of 2026-11-10. */

/** Nightsoul points drain per frame: 0.5 every 6 frames in Ring form, 0.9 in Flamestrider */
const RING_RATE = 0.5 / 6
const BIKE_RATE = 0.9 / 6
/** Spinning on the Flamestrider (its Charged Attack before the finisher) */
const SPIN_RATE = 1.1 / 6
/** Fighting Spirit: 0 to 200; a burst needs 100 */
export const MAX_SPIRIT = 200
export const BURST_SPIRIT = 100
/** The burst's buff (no Nightsoul drain, the Spirit it spent as a stat) starts 105 frames in, 7 s long */
export const BURST_BUFF_START = 105
export const BURST_BUFF = 7 * 60 + 1
export const BIKE_FINISHER_HITLAG = 3
/** Skill recast (form switch) cooldown (gcsim's skillRecastCD) */
export const SKILL_RECAST_CD = 60
/** Rings of Searing Radiance: every 2 s in Ring form */
const RADIANCE_INTERVAL = 2 * 60
/** C6: a Flamestrider hit every 3 s in Flamestrider form */
const C6_INTERVAL = 3 * 60
const C6_INITIAL_DELAY = 12
const C6_REFUND = 80
const C6_REFUND_THRESHOLD = 5
const C6_REFUND_CD = 15 * 60

export type MavHit = Parameters<SimContext['hit']>[1]

/**
 * Her own clock, which her hitlag pauses: the Nightsoul drain, the burst's buff and C1's are kept on
 * it. The Rings are gadgets with timers of their own (game files; gcsim has them on her clock).
 */
export const clock = (c: SimContext) => c.characterFrame('Mavuika')

export interface MavuikaState {
  /** Nightsoul points, as of `pointsAt` */
  points: number
  pointsAt: number
  /** The Nightsoul Blessing is up (it ends when the points run out) */
  blessing: boolean
  /** Fighting Spirit, 0 to 200 */
  spirit: number
  /** Flamestrider form (otherwise Ring) */
  bike: boolean
  /** The burst's buff is from burstStart to burstEnd (it ends early on a swap) */
  burstStart: number
  burstEnd: number
  /** The Fighting Spirit the burst spent: its buff's state */
  burstStacks: number
  /** Only the latest Flamestrider Charged Attack has its finisher */
  chargeToken: number
  /** That attack's spin until the finisher is on: when it began, and its last hit's frame of it */
  spin?: { from: number; last: number }
  /** The frame of her clock the spin (and its Nightsoul use) ends at */
  spinUntil: number
  /** The Ring form's radiance chain, and the Flamestrider form's C6 chain (their start frames) */
  ringSrc: number
  bikeSrc: number
  /** A normal attack hit may gain Fighting Spirit from this frame (0.1 s ICD) */
  naIcd: number
  /** The step after her last Flamestrider Normal Attack: a Sprint and the end of the blessing keep it */
  savedNormal: number
  /** The hitlag she had so far: the game's time less her clock, for `cooldownKey` */
  lag: number
  /** C1: the last frame she gained Fighting Spirit, and whether its ATK buff is on */
  lastGain: number
  c1On: boolean
  /** C2: the Ring's DEF shred is on (Ring form, or either form at C6, in the blessing) */
  c2On: boolean
  c6BikeReady: number
  c6RefundReady: number
  /** A4: only the latest burst's 20 s buff */
  a4Token: number
  /** Her last action was a jump (the Flamestrider plunge follows one): for `variant` */
  lastJump: boolean
  /** Cached constellation for `cooldownKey` (which does not receive SimContext) */
  cons: number
  /** When the 15 s Skill cooldown is next ready (for detecting form-switch recasts in `cooldownKey`) */
  skillReadyAt: number
  /** End frame of gcsim's `skillRecastCDKey` (60 f): used by CA windup skip after Skill */
  recastCdEnd: number
}

export const maxPoints = (c: number) => (c >= 1 ? 120 : 80)

export const spiritMul = (c: number) => (c >= 1 ? 1.25 : 1)

const inBurst = (s: MavuikaState, t: number) =>
  t >= s.burstStart && t < s.burstEnd

function tryC6Refund(s: MavuikaState, t: number, cons: number) {
  if (
    cons >= 6 &&
    s.blessing &&
    s.bike &&
    s.points <= C6_REFUND_THRESHOLD + 1e-9 &&
    t >= s.c6RefundReady
  ) {
    s.points = Math.min(maxPoints(cons), s.points + C6_REFUND)
    s.c6RefundReady = t + C6_REFUND_CD
    return true
  }
  return false
}

/**
 * Frames of Nightsoul drain from frame `from`: the points lose their rate per frame while the
 * blessing is up, and become Fighting Spirit (C1: the last frame that happened)
 */
function drain(s: MavuikaState, from: number, frames: number, cons: number) {
  const rate = !s.bike ? RING_RATE : from < s.spinUntil ? SPIN_RATE : BIKE_RATE
  let at = from
  const end = from + frames
  while (at < end && s.blessing) {
    tryC6Refund(s, at, cons)
    let step = end - at
    const toEmpty = s.points / rate
    if (toEmpty < step) step = toEmpty
    if (cons >= 6 && s.bike) {
      if (s.points > C6_REFUND_THRESHOLD) {
        const toThreshold = (s.points - C6_REFUND_THRESHOLD) / rate
        if (toThreshold < step) step = toThreshold
      } else if (s.c6RefundReady > at && s.c6RefundReady < at + step) {
        step = s.c6RefundReady - at
      }
    }
    const used = Math.min(s.points, step * rate)
    s.points -= used
    s.spirit = Math.min(MAX_SPIRIT, s.spirit + used * spiritMul(cons))
    if (used > 0) s.lastGain = Math.max(s.lastGain, at + used / rate)
    at += step
    if (!tryC6Refund(s, at, cons) && s.points < 0.001) {
      s.points = 0
      s.blessing = false
    }
    if (step <= 1e-9) break
  }
}

/** Brings the Nightsoul points (and the Fighting Spirit they become) up to frame `t` */
export function settle(s: MavuikaState, t: number, cons: number) {
  let at = s.pointsAt
  while (at < t) {
    // (the burst's buff stops the drain; each piece runs to the next change)
    const end = Math.min(
      t,
      ...[s.burstStart, s.burstEnd, s.spinUntil].filter((change) => change > at)
    )
    if (!inBurst(s, at) && s.blessing) drain(s, at, end - at, cons)
    at = end
  }
  s.pointsAt = t
}

/** A discrete Nightsoul use (a dash, a Flamestrider hit, a radiance tick) at frame `t` of her clock */
export function spend(
  s: MavuikaState,
  t: number,
  amount: number,
  cons: number
) {
  settle(s, t, cons)
  if (!s.blessing || inBurst(s, t)) return
  const used = Math.min(s.points, amount)
  s.points -= used
  s.spirit = Math.min(MAX_SPIRIT, s.spirit + used * spiritMul(cons))
  if (used > 0) s.lastGain = t
  if (!tryC6Refund(s, t, cons) && s.points < 0.001) {
    s.points = 0
    s.blessing = false
  }
}

export const consume = (c: SimContext, s: MavuikaState, amount: number) =>
  spend(s, clock(c), amount, c.constellation('Mavuika'))

/** Nightsoul points generated now: the blessing starts with them, or they are added to it */
export function gainPoints(c: SimContext, s: MavuikaState, amount: number) {
  const cons = c.constellation('Mavuika')
  settle(s, clock(c), cons)
  const wasBlessing = s.blessing
  if (!s.blessing) {
    s.blessing = true
    s.points = Math.min(maxPoints(cons), amount)
  } else s.points = Math.min(maxPoints(cons), s.points + amount)
  if (!wasBlessing && s.blessing && s.bike) startBikeC6(c, s)
}

/**
 * C6, Flamestrider form: a Scorching Ring of Searing Radiance follows her and deals 500% ATK every
 * 3 s while the form lasts (gcsim's c6RingAtk uses 400%, the game text says 500%)
 */
const c6Tick = (s: MavuikaState, src: number) => (c: SimContext) => {
  settle(s, clock(c), c.constellation('Mavuika'))
  if (s.bikeSrc !== src || !s.bike || !s.blessing) return
  s.c6BikeReady = c.now + C6_INTERVAL
  hitAt(c, s, 0, {
    characterKey: 'Mavuika',
    path: ['constellation6', 'ringDmg'],
    tag: 'skill',
    element: 'pyro',
    applies: false,
    icd: 'none',
    nightsoul: true,
    label: 'Scorching Ring of Searing Radiance (C6)',
  })
  c.at(C6_INTERVAL, c6Tick(s, src))
}

function startBikeC6(c: SimContext, s: MavuikaState) {
  if (c.constellation('Mavuika') < 6 || !s.bike || !s.blessing) return
  s.bikeSrc = c.now
  const delay = Math.max(C6_INITIAL_DELAY, s.c6BikeReady - c.now)
  c.at(delay, c6Tick(s, c.now))
}

export function enterBike(c: SimContext, s: MavuikaState) {
  s.bike = true
  if (s.blessing) startBikeC6(c, s)
}

/** Rings of Searing Radiance: a hit and a Nightsoul cost every 2 s, while in Ring form */
const radianceTick = (s: MavuikaState, src: number) => (c: SimContext) => {
  const cons = c.constellation('Mavuika')
  settle(s, clock(c), cons)
  if (s.ringSrc !== src || s.bike || !s.blessing) return
  hitAt(c, s, 0, {
    characterKey: 'Mavuika',
    path: ['skill', 'radianceDmg'],
    tag: 'skill',
    element: 'pyro',
    applies: true,
    icd: 'none',
    nightsoul: true,
    label: 'Rings of Searing Radiance',
  })
  // C6, Ring form: a Flamestrider crashes into the struck opponent for 200% ATK
  if (cons >= 6)
    hitAt(c, s, 3, {
      characterKey: 'Mavuika',
      path: ['constellation6', 'flamestriderDmg'],
      blunt: true,
      poiseDamage: 75,
      tag: 'skill',
      element: 'pyro',
      applies: false,
      icd: 'none',
      nightsoul: true,
      label: 'Flamestrider (C6)',
    })
  consume(c, s, 3)
  c.at(RADIANCE_INTERVAL, radianceTick(s, src))
}

export function enterRing(c: SimContext, s: MavuikaState) {
  s.bike = false
  s.ringSrc = c.now
  c.at(RADIANCE_INTERVAL, radianceTick(s, c.now))
}

/** The sheet's burstSpirit state for the Spirit the burst spent (100 to 200, by 10) */
export const burstState = (stacks: number) =>
  String(Math.min(200, Math.max(100, Math.floor(stacks / 10) * 10)))

/**
 * A hit of hers. Her conditionals (the burst's buff, C2's form) can end early (a swap) or change
 * with the form, and a window can't be cut once pushed: each is on for the hit's frame only.
 */
export function hitAt(
  ctx: SimContext,
  s: MavuikaState,
  delay: number,
  hit: MavHit
) {
  const buffs = (c: SimContext) => {
    const cons = c.constellation('Mavuika')
    settle(s, clock(c), cons)
    if (inBurst(s, clock(c)))
      c.buff(
        'Mavuika',
        ['Mavuika', 'burstSpirit'],
        burstState(s.burstStacks),
        0,
        1
      )
    // C2 in the blessing, Flamestrider form: her own hits deal more (+200 base ATK); in Ring form
    // the base ATK comes with the Ring's shred state (c2Update)
    if (cons >= 2 && s.bike && s.blessing)
      c.buff('Mavuika', ['Mavuika', 'c2FlameForm'], 'on', 0, 1)
  }
  if (delay <= 0) buffs(ctx)
  else ctx.at(delay, buffs)
  ctx.hit(delay, hit)
}

/**
 * C1: +40% ATK for 8 s after gaining Fighting Spirit (gcsim: 10 s; the game text and skillParam
 * say 8 s). C2: while the Ring follows her in the blessing (Ring form; either form at C6), nearby
 * opponents' DEF is decreased by 20% (and she has +200 base ATK). Both are kept as states and
 * brought up to date whenever a hit lands, so every hit sees them as of its frame.
 */
const C1_DURATION = 8 * 60

export function consUpdate(ctx: SimContext, s: MavuikaState) {
  const cons = ctx.constellation('Mavuika')
  if (cons >= 1) {
    const on = clock(ctx) < s.lastGain + C1_DURATION
    if (on !== s.c1On) {
      s.c1On = on
      ctx.state('Mavuika', ['Mavuika', 'c1GainSpirit'], on ? 'on' : '')
    }
  }
  if (cons >= 2) {
    const on = s.blessing && (!s.bike || cons >= 6)
    if (on !== s.c2On) {
      s.c2On = on
      ctx.state('Mavuika', ['Mavuika', 'c2RingForm'], on ? 'on' : '')
    }
  }
}
