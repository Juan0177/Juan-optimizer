import type { RotationAction } from '../parse'
import type { ActionResult, SimContext, SimHit } from '../types'
import { defineKit } from '../types'
import {
  flatEnergy,
  KQMSIM,
  type NormalHit,
  normalString,
  templateJump,
} from './common'

/* Adapted from KQM-git/kqmsim (AGPLv3), commit 7bdf45f, internal/characters/mitya; frames from its
 * 47a6bc7 recount (b6d8459) and recast window (fa5a7f3). */
const normals: NormalHit[] = [
  { hitmarks: [19], toNormal: 28, toCharged: 40, toAbil: 19, frames: 42 },
  { hitmarks: [20], toNormal: 33, toCharged: 45, toAbil: 20, frames: 52 },
  {
    hitmarks: [32],
    toNormal: 51,
    toCharged: 63,
    toAbil: 32,
    into: { walk: 59 },
    frames: 63,
  },
]
/** With the Overload core every Normal Attack cancels at its hit (kqmsim attack.go) */
const overloadNormals: NormalHit[] = normals.map((n) => ({
  ...n,
  toNormal: n.hitmarks[0],
  toCharged: n.hitmarks[0],
}))
const PULSE_EVERY = 88
/** A Beacon for every 1.5 s of the timer a Stellar-Conduct reaction starts, 0.1 s after it */
const BEACON_EVERY = 90
const BEACON_TIMER_DELAY = 6
/** A Beacon too many to the Steady core's use of it, and to its strike (the dump's 0.45 s, 2 × 0.15 s) */
const SURGE_USE = 27
const SURGE_STRIKE = 18
/** The recast window: 283 + 90 frames from the core (kqmsim skillRecastKey) */
const RECAST_WINDOW = 373
/** Gradient Detonation's endlag into the next action (kqmsim specialChargeEndlag; 14 otherwise) */
const DETONATION_ENDLAG: Partial<Record<string, number>> = {
  normal: 3,
  skill: 1,
  burst: 3,
  dash: 0,
  jump: 0,
  swap: 0,
  wait: 0,
}
interface State {
  mode: 'steady' | 'overloaded' | ''
  end: number
  version: number
  recastEnd: number
  recastReady: number
  prisms: number
  prismExpiry: number
  /** The Beacons' timer runs until then; it started (what it had counted included) at `gainFrom` */
  gainUntil: number
  gainFrom: number
  a4: number
  a4End: number
  c4: number
  c1EnergyReady: number
  /** The Gradient Detonation held now: a dash or jump ends it, and its finishing strike with it */
  hold: number
  /** His own last action on the field (none: he starts Idle, as after a swap-in) */
  lastKind: string | undefined
  /** When that action's animation ends, on his clock (after it: Idle) */
  animationEnd: number
}
const hit = (
  c: SimContext,
  delay: number,
  path: string[],
  label: string,
  tag: SimHit['tag'] = 'directStellarConduct',
  applies = false,
  weight = 1
) =>
  c.hit(delay, {
    path,
    label,
    tag,
    element: 'electro',
    applies,
    // (gcsim: normal attacks use the standard normal-attack ICD; his burst, charged and press/hold
    // skill hits have none)
    icd: tag === 'normal' ? 'normal' : 'none',
    weight,
  })
const set = (c: SimContext, key: string, value: string) =>
  c.state('Mitya', ['Mitya', key], value)
function sync(c: SimContext, s: State) {
  set(c, 'detectionCore', c.now < s.end ? s.mode : '')
  set(c, 'gradientBeacons', s.prisms > 0 ? `${s.prisms}` : '')
  set(c, 'a4Stacks', c.now < s.a4End ? `${s.a4}` : '')
  set(c, 'a0StellarRadianceSc', c.radiance === 'conduct' ? 'on' : '')
}
/**
 * C4: the Detection Core deals one Stellar-Conduct hit for every 5 Gradient Beacons consumed while
 * it is on the field (game text; the pinned kqmsim counts Beacons gained instead). Consumption:
 * the Steady core's overflow, its detonation, and Gradient Detonation charged attacks.
 */
function consumed(c: SimContext, s: State, count: number) {
  // The expiry detonation (at the end frame) still belongs to the core.
  if (c.constellation('Mitya') < 4 || c.now > s.end || !s.mode) return
  s.c4 += count
  while (s.c4 >= 5) {
    s.c4 -= 5
    hit(c, 0, ['constellation4', 'dmg'], 'Mitya C4 (Stellar-Conduct)')
  }
}
function addPrism(c: SimContext, s: State) {
  s.prisms++
  // C1: 10 Energy as a Beacon is created, once per 8 s (the dump's Mitya_CreateShardEvent; the
  // reference restores it as one is consumed)
  if (c.constellation('Mitya') >= 1 && c.now >= s.c1EnergyReady) {
    s.c1EnergyReady = c.now + 480
    flatEnergy(c, 0, 10, 'Mitya C1')
  }
  const max = c.constellation('Mitya') >= 1 ? 5 : 4
  if (s.prisms > max && s.mode === 'steady' && c.now < s.end) {
    s.prisms--
    c.at(SURGE_USE, (c2) => {
      if (s.mode !== 'steady' || c2.now >= s.end) return
      hit(
        c2,
        SURGE_STRIKE,
        ['skill', 'steadyConsumeDmg'],
        'Prism Surge (Stellar-Conduct)'
      )
      consumed(c2, s, 1)
    })
  } else s.prisms = Math.min(max, s.prisms)
  s.prismExpiry = c.now + 600 // 6 s base + 4 s A4
  // A Beacon creates his Polestar Field, there until the Beacons' timer ends (dump
  // Avatar_Mitya_Shard_CreateShard makes gadget 41136005; UNIQUE_Mitya_Shard_LifeTimer removes it)
  c.holdPolestarField(600)
  s.a4 = Math.min(4, (c.now < s.a4End ? s.a4 : 0) + 1)
  s.a4End = c.now + 900
  sync(c, s)
  c.at(600, (c2) => {
    if (c2.now >= s.prismExpiry) {
      s.prisms = 0
      sync(c2, s)
    }
  })
  c.at(900, (c2) => {
    if (c2.now >= s.a4End) sync(c2, s)
  })
}
function detonate(c: SimContext, s: State) {
  consumed(c, s, s.prisms)
  if (s.prisms)
    c.hit(0, {
      path: ['skill', 'steadyDetonateDmg'],
      label: 'Prism Shatter (Stellar-Conduct)',
      tag: 'directStellarConduct',
      element: 'electro',
      weight: s.prisms,
      // (the game clears the Beacons as the detonation appears, 0.25 s before its strike: the strike
      // reads A1's EM without them; C6's 115% is in its own formula)
    })
  s.prisms = 0
  sync(c, s)
}
function pulse(c: SimContext, s: State, version: number) {
  if (version !== s.version || s.mode !== 'steady' || c.now >= s.end) return
  sync(c, s)
  c.hit(0, {
    path: ['skill', 'steadyCoreDmg'],
    label: 'Skill Pulse',
    tag: 'skill',
    element: 'electro',
    applies: true,
    icd: 'skill',
  })
  c.at(PULSE_EVERY, (c2) => pulse(c2, s, version))
}
function core(c: SimContext, s: State, mode: State['mode']) {
  if (s.mode === 'steady' && c.now < s.end) detonate(c, s)
  // (C4's count of consumed Beacons carries over from core to core: the game's
  // _ABILITY_Mitya_C4_ConsumeCount is reset only when the ability starts)
  s.mode = mode
  s.end = c.now + 1500
  s.recastEnd = c.now + RECAST_WINDOW
  s.recastReady = c.now + 90
  const version = ++s.version
  if (c.constellation('Mitya') >= 1) addPrism(c, s)
  sync(c, s)
  if (mode === 'steady') c.at(PULSE_EVERY, (c2) => pulse(c2, s, version))
  c.at(1500, (c2) => {
    if (version !== s.version) return
    if (s.mode === 'steady') detonate(c2, s)
    s.mode = ''
    sync(c2, s)
  })
}
/**
 * The Beacons' timer (dump Avatar_Mitya_Shard_CreateManager): a reaction gives it 3 s, 6 s with an
 * Overload core (A1), and it makes one at every 1.5 s counted. What it has counted stays when it stops.
 */
function gain(c: SimContext, s: State) {
  if (c.now > s.gainUntil) {
    s.gainFrom += c.now - s.gainUntil
    nextBeacon(c, s)
  }
  s.gainUntil =
    c.now + 180 + (s.mode === 'overloaded' && c.now < s.end ? 180 : 0)
}
function nextBeacon(c: SimContext, s: State) {
  const at = s.gainFrom + BEACON_EVERY
  c.at(at - c.now, (c2) => {
    if (at !== s.gainFrom + BEACON_EVERY || at > s.gainUntil) return
    s.gainFrom = at
    addPrism(c2, s)
    nextBeacon(c2, s)
  })
}
export const kit = defineKit({
  sampled: (constellation) => constellation >= 6,
  characterKey: 'Mitya',
  element: 'electro',
  source: `${KQMSIM}/mitya`,
  init: (): State => ({
    mode: '',
    end: -1,
    version: 0,
    recastEnd: -1,
    recastReady: -1,
    prisms: 0,
    prismExpiry: -1,
    gainUntil: -1,
    gainFrom: -1,
    a4: 0,
    a4End: -1,
    c4: 0,
    c1EnergyReady: -1,
    hold: 0,
    lastKind: undefined,
    animationEnd: -1,
  }),
  onStart(c) {
    if (c.constellation('Mitya') >= 4)
      c.note(
        'Mitya C4: counts Gradient Beacons consumed by the Detection Core (game text; the reference counts Beacons gained).'
      )
  },
  // E tapped again within 6 s switches the Detection Core's state, and with an Overload core his
  // charged attack is Gradient Detonation: each with its own frames
  variant(ctx, s: State, action) {
    if (action.kind === 'skill' && !action.hold && ctx.now < s.recastEnd)
      return { key: 'switch', label: 'Switch the Detection Core' }
    if (action.kind === 'charged' && s.mode === 'overloaded' && ctx.now < s.end)
      return {
        key: 'overload',
        label: 'Gradient Detonation',
        mode: 'Detection Core: Overload',
      }
    return undefined
  },
  staminaCost: (ctx, s: State, action) =>
    action.kind === 'charged' && s.mode === 'overloaded' && ctx.now < s.end
      ? 0
      : undefined,
  act(ctx, s: State, action, previous) {
    sync(ctx, s)
    if (action.kind === 'dash' || action.kind === 'jump') s.hold++
    const idle =
      s.lastKind === undefined ||
      ctx.characterFrame('Mitya') - ctx.late > s.animationEnd
    const result = play(ctx, s, action, previous, idle)
    s.lastKind = action.kind
    s.animationEnd =
      ctx.characterFrame('Mitya') +
      (result.duration
        ? 1200
        : Math.max(
            result.frames,
            ...Object.values(result.framesInto ?? {}).filter(
              (f): f is number => f !== undefined
            )
          ))
    return result
  },
  onSwapOut(_ctx, s: State) {
    s.lastKind = undefined
  },
  // A recast waits out its 1.5 s cooldown (gcsim's ActionReady) instead of being skipped
  actionReadyAt: (ctx, s: State, action) =>
    action.kind === 'skill' &&
    !action.hold &&
    ctx.now < s.recastEnd &&
    ctx.now < s.recastReady
      ? s.recastReady
      : ctx.now,
  // A second tap E in the rotation past the 6 s window to switch the Detection Core (the core
  // still up) is a new Skill: it waits for the 18 s cooldown (usually something before it waited
  // and pushed it out of the window)
  waitNote: (s: State, action, now, again) =>
    again &&
    action.kind === 'skill' &&
    !action.hold &&
    s.recastEnd >= 0 &&
    now >= s.recastEnd &&
    now < s.end
      ? `Mitya's ${action.text} came more than 6 s after his Skill, so it is a new Skill (18 s cooldown) instead of switching the Detection Core: switch it within 6 s (what comes before it waiting can push it out).`
      : undefined,
  cooldownKey: (s: State, action, now) =>
    action.kind === 'skill' && !action.hold && now < s.recastEnd
      ? undefined
      : action.kind === 'skill' || action.kind === 'burst'
        ? action.kind
        : undefined,
  onHit(ctx, s: State, h) {
    if (h.path[0] !== '_reaction' || h.path[1] !== 'stellarConduct') return
    ctx.at(BEACON_TIMER_DELAY, (c) => gain(c, s))
  },
})

function play(
  ctx: SimContext,
  s: State,
  action: RotationAction,
  previous: RotationAction | undefined,
  idle: boolean
): ActionResult {
  switch (action.kind) {
    case 'normal':
      return normalString(
        s.mode === 'overloaded' && ctx.now < s.end ? overloadNormals : normals,
        action.count ?? 1,
        (i, t) => hit(ctx, t, ['normal', `${i}`], `N${i + 1}`, 'normal', true),
        ctx
      )
    case 'skill': {
      if (!action.hold && ctx.now < s.recastEnd) {
        if (ctx.now < s.recastReady)
          return {
            frames: 0,
            failed: 'Mitya: Skill recast is on its 1.5 s cooldown.',
          }
        s.recastReady = ctx.now + 90
        const version = ++s.version
        // A recast only changes the core's state: the Steady core consumes the Beacons when its
        // duration ends or another core is created (game text), so they stay for Gradient
        // Detonation. (The pinned kqmsim detonates here; KQM-git/kqmsim#31 removes it.)
        if (s.mode === 'steady') {
          if (s.prisms)
            ctx.note(
              'Mitya: switching to Overload keeps the Gradient Beacons (game text; the reference consumes them).'
            )
          s.mode = 'overloaded'
        } else {
          s.mode = 'steady'
          ctx.at(PULSE_EVERY, (c) => pulse(c, s, version))
        }
        sync(ctx, s)
        ctx.at(Math.max(0, s.end - ctx.now), (c) => {
          if (version !== s.version) return
          if (s.mode === 'steady') detonate(c, s)
          s.mode = ''
          sync(c, s)
        })
        return { frames: 1 }
      }
      const hold = action.hold
      hit(
        ctx,
        hold ? 36 : 23,
        ['skill', hold ? 'holdDmg' : 'tapDmg'],
        hold ? 'Skill (Hold)' : 'Skill (Press)',
        'skill',
        true
      )
      ctx.at(hold ? 35 : 22, (c) => {
        // (the hold makes no Beacon of its own in the dump; kqmsim adds one)
        core(c, s, hold ? 'overloaded' : 'steady')
      })
      const cooldown = { key: 'skill', frames: 1080, delay: hold ? 35 : 22 }
      return hold
        ? {
            frames: 57,
            framesInto: {
              normal: 55,
              charged: 55,
              skill: 55,
              burst: 55,
              dash: 44,
              jump: 44,
              swap: 43,
            },
            cooldown,
          }
        : {
            // (live 7.3 hit logs: the Burst 30 frames after the tap, kqmsim 25)
            frames: 29,
            framesInto: {
              normal: 27,
              charged: 24,
              skill: 25,
              burst: 30,
              jump: 27,
              swap: 23,
            },
            cooldown,
          }
    }
    case 'burst':
      ctx.hit(116, {
        path: ['burst', 'dmg'],
        tag: 'burst',
        element: 'electro',
        applies: true,
        durability: 50,
        icd: 'none',
        label: 'Burst',
      })
      for (let i = 0; i < 3; i++) ctx.at(119, (c) => addPrism(c, s))
      return {
        frames: 130,
        framesInto: {
          normal: 109,
          charged: 106,
          skill: 107,
          dash: 107,
          jump: 107,
          swap: 106,
        },
        cooldown: { key: 'burst', frames: 900 },
      }
    case 'charged': {
      if (s.mode !== 'overloaded' || ctx.now >= s.end) {
        // kqmsim's windup by his state: Idle, a Charged Attack or a Skill 13, a Burst 11, none
        // out of a Normal Attack, a dash or a jump
        if (action.beacons)
          ctx.warn(
            `Mitya: "${action.text}" is a plain Charged Attack: only Gradient Detonation (Detection Core: Overload) spends Beacons.`
          )
        const windup = idle
          ? 13
          : s.lastKind === 'charged' || s.lastKind === 'skill'
            ? 13
            : s.lastKind === 'burst'
              ? 11
              : 0
        ctx.frameTrace?.windups.push({ at: 0, frames: windup })
        hit(
          ctx,
          42 + windup,
          ['charged', 'dmg'],
          'Charged Attack',
          'charged',
          true
        )
        return {
          frames: 63 + windup,
          framesInto: {
            normal: 53 + windup,
            charged: 52 + windup,
            skill: 53 + windup,
            burst: 54 + windup,
            dash: 42 + windup,
            jump: 42 + windup,
            swap: 41 + windup,
          },
        }
      }
      let duration = 62 + (idle ? 14 : 0)
      // (stopped after some Beacons: how long until a dash or jump, before the finishing strike)
      let untilDash: number | undefined
      const held = ++s.hold
      const tick = (c: SimContext, left = action.beacons) => {
        if (!s.prisms) return
        const last = s.prisms === 1 || left === 0
        if (left === 0) untilDash = duration
        // (the last Beacon: its tick 21 frames on, its strike 30 more after it)
        const delay = last ? 21 : 18
        duration += last ? 21 + 30 : 18
        c.at(delay, (c2) => {
          if (left === 0 && s.hold !== held) return
          s.prisms = Math.max(0, s.prisms - 1)
          consumed(c2, s, 1)
          hit(
            c2,
            last ? 30 : 0,
            ['charged', 'gradientStellarDmg'],
            'Special Charge (Stellar-Conduct)'
          )
          if (c2.constellation('Mitya') >= 6 && c2.random() < 0.34)
            addPrism(c2, s)
          sync(c2, s)
          if (!last) tick(c2, left && left - 1)
        })
      }
      ctx.at(duration, (c) => {
        hit(c, 0, ['charged', 'gradientDmg'], 'Special Charge', 'charged', true)
        tick(c)
      })
      const into = (next?: string) =>
        untilDash !== undefined && (next === 'dash' || next === 'jump')
          ? untilDash
          : duration + (DETONATION_ENDLAG[next ?? ''] ?? 14)
      return {
        frames: into(),
        framesInto: Object.fromEntries(
          Object.keys(DETONATION_ENDLAG).map((k) => [k, into(k)])
        ),
        duration: into,
      }
    }
    case 'dash':
      return { frames: 21, framesInto: { jump: 2 } }
    case 'jump':
      return templateJump('boy', 'catalyst', previous, ctx)
    default:
      return {
        frames: 0,
        failed: `Mitya: ${action.text} is not implemented in kqmsim.`,
      }
  }
}
