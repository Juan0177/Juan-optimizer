import type { ActionResult, SimContext } from '../types'
import { defineKit } from '../types'
import {
  flatEnergy,
  GCSIM,
  joined,
  ledString,
  type NormalHit,
  normalString,
  particleMarker,
  pausedBy,
  pressesWithin,
  rotationBuffsOf,
  startDelays,
  templateJump,
  warnGroundPlunge,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/varesa, main as of 2026-11-10. */

/** The Electro normal string */
const varesaNormals: NormalHit[] = [
  {
    hitmarks: [23],
    hitlag: [4],
    toNormal: 33,
    toCharged: 23,
    toAbil: 23,
    frames: 49,
  },
  {
    hitmarks: [7],
    hitlag: [4],
    toNormal: 30,
    toCharged: 17,
    toAbil: 7,
    into: { walk: 28 },
    frames: 30,
  },
  {
    hitmarks: [33],
    hitlag: [6],
    toNormal: 45,
    toCharged: 32,
    toAbil: 33,
    into: { wait: 32 },
    frames: 59,
  },
]

/** Fiery Passion: the same string in the Nightsoul Blessing */
const varesaFieryNormals: NormalHit[] = [
  {
    hitmarks: [17],
    hitlag: [6],
    toNormal: 29,
    toCharged: 31,
    toAbil: 17,
    frames: 39,
  },
  {
    hitmarks: [29],
    hitlag: [6],
    toNormal: 39,
    toCharged: 25,
    toAbil: 29,
    into: { wait: 25 },
    frames: 47,
  },
  {
    hitmarks: [37],
    hitlag: [6],
    toNormal: 63,
    toCharged: 37,
    toAbil: 37,
    frames: 63,
  },
]

/**
 * The plunge's falling hit on the way down (gcsim's plungeCollision, 6 frames before the High
 * Plunge's hitmark): Plunge DMG, no Electro applied. gcsim plays it with the plunge's `collision`
 * option, which KQM's Varesa sims always set: played on every plunge here.
 */
const COLLISION_HITMARK = 37 - 6

/** Plunges: gcsim's hitmark, the sheet node, frames and cancels of each variant */
const plunges = {
  high: {
    hitmark: 37,
    node: 'high',
    label: 'High Plunge',
    frames: 72,
    into: {
      normal: 40,
      charged: 47,
      skill: 40,
      burst: 40,
      dash: 40,
      jump: 51,
      swap: 37,
    },
  },
  fieryHigh: {
    hitmark: 41,
    node: 'fphigh',
    label: 'Fiery Passion High Plunge',
    frames: 90,
    into: {
      normal: 47,
      charged: 46,
      skill: 47,
      burst: 47,
      dash: 40,
      jump: 79,
      swap: 45,
    },
  },
  low: {
    hitmark: 37,
    node: 'low',
    label: 'Low Plunge',
    frames: 75,
    into: {
      normal: 40,
      charged: 39,
      skill: 39,
      burst: 39,
      dash: 37,
      jump: 50,
      swap: 38,
    },
  },
  fieryLow: {
    hitmark: 40,
    node: 'fplow',
    label: 'Fiery Passion Low Plunge',
    frames: 91,
    into: {
      normal: 46,
      charged: 45,
      skill: 45,
      burst: 46,
      dash: 40,
      jump: 76,
      swap: 46,
    },
  },
}

const NS_MAX = 40
/** Nightsoul Blessing: 15 s */
const BLESSING = 900
/** Apex Drive: 140 frames */
const APEX = 140
/** Follow-Up Strike window after a Rush: 5 s */
const FOLLOW_UP = 300
/** Rush: 9 s per charge, 2 charges */
const RUSH_CD = 540

/** Her states' frames (`…Until`, `blessedUntil`) are on her own clock, which her hitlag holds */
interface VaresaState {
  /** Nightsoul points (0–40) */
  points: number
  /** The Nightsoul Blessing (fiery attacks) and its end; the token tells a live blessing's timer
   * from an old one */
  blessed: boolean
  blessedUntil: number
  blessToken: number
  /** The blessing's first Rush is free (no cooldown, no charge) */
  freeSkill: boolean
  /** A Fiery Passion plunge spent the points: the blessing ends at the next action */
  exitNS: boolean
  /** Follow-Up Strike: the next charged attack is the quick one, to this frame */
  followUntil: number
  /** Apex Drive (the Volcanic Kablam is ready), with its token */
  apex: boolean
  apexToken: number
  /**
   * The last action was a Volcanic Kablam: gcsim's attack windup checks for the burst state, but
   * the Kablam's state is a plunge, so the next normal attack keeps the full 6-frame windup
   */
  lastKablam: boolean
  /** The last action was a charged attack (a Follow-Up Strike included): a plunge is the high one */
  lastCharged: boolean
  /** A1 Rainbow Crash and C4 Diligent Refinement last to these frames (or their first impact) */
  a1Until: number
  c4Until: number
  /**
   * When Apex Drive last ended without its Kablam, and why (a Rush, or its 2.3 s ran out): what a
   * full Flying Kick right after it is explained by
   */
  apexLost?: { at: number; why: 'rush' | 'expired' }
}

const clock = (ctx: SimContext) => ctx.characterFrame('Varesa')

/** Nightsoul Blessing starts: 15 s, and the next Rush is free */
function enterBlessing(ctx: SimContext, s: VaresaState) {
  s.blessed = true
  s.blessedUntil = clock(ctx) + BLESSING
  s.freeSkill = true
  const token = ++s.blessToken
  ctx.atCharacter('Varesa', BLESSING, () => {
    if (s.blessToken === token) {
      s.blessed = false
      s.freeSkill = false
    }
  })
}

/** The blessing ends (at the next action after a Fiery Passion plunge) */
function exitBlessing(s: VaresaState) {
  s.blessed = false
  s.freeSkill = false
  s.exitNS = false
  s.blessToken++
}

/** Nightsoul points; a full gauge from a plunge or a Flying Kick starts the blessing */
function gainPoints(
  ctx: SimContext,
  s: VaresaState,
  amount: number,
  enter: boolean
) {
  s.points = Math.min(NS_MAX, s.points + amount)
  if (enter && s.points >= NS_MAX && !s.blessed) enterBlessing(ctx, s)
}

/** Apex Drive: from a plunge at C2+, or in the blessing */
function startApex(ctx: SimContext, s: VaresaState) {
  // C6: 30 Energy on entering Apex Drive
  if (ctx.constellation('Varesa') >= 6)
    flatEnergy(ctx, 0, 30, 'Varesa C6', { owner: 'Varesa' })
  s.apex = true
  s.apexLost = undefined
  const token = ++s.apexToken
  ctx.atCharacter('Varesa', APEX + 1, (c2) => {
    if (s.apexToken !== token) return
    s.apex = false
    s.apexLost = { at: c2.now, why: 'expired' }
  })
}

/**
 * Why a Q is her full Flying Kick when a Volcanic Kablam may have been meant: its Apex Drive came
 * from a Fiery Passion plunge, lasts 2.3 s, and a Rush ends it
 */
function kablamMissed(s: VaresaState, now: number): string | undefined {
  const lost = s.apexLost
  if (!lost || now - lost.at > 4 * 60) return undefined
  return lost.why === 'rush'
    ? 'Varesa: her Q was the full Flying Kick (70 Energy, 18 s cooldown), not the Volcanic Kablam (30 Energy, no wait): a Rush after her Fiery Passion plunge ended Apex Drive. Use the Q before that Rush.'
    : 'Varesa: her Q was the full Flying Kick (70 Energy, 18 s cooldown), not the Volcanic Kablam (30 Energy, no wait): Apex Drive lasts 2.3 s after her Fiery Passion plunge and ran out first. Use the Q sooner after the plunge.'
}

/**
 * A plunge impact's flat bonuses, read at the cast and spent when the impact hits (gcsim's
 * a1PlungeBonus / c4FlatBonus in FlatDmg, a1Cancel / c4CB on the hit): A1 Rainbow Crash and C4
 * Diligent Refinement (not the Kablam's). C4's +100% DMG goes to this burst instance only when
 * Fiery Passion or Apex Drive is up as it is used (the game text; gcsim checks at the hit, so its
 * Flying Kick outside the blessing gets both).
 */
function impactStates(
  ctx: SimContext,
  s: VaresaState,
  hitmark: number,
  kablam: boolean
) {
  const a1 = clock(ctx) <= s.a1Until
  const c4 = !kablam && clock(ctx) <= s.c4Until
  ctx.at(hitmark, () => {
    s.a1Until = -1
    if (!kablam) s.c4Until = -1
  })
  return [
    {
      owner: 'Varesa' as const,
      path: ['Varesa', 'a1Rainbow'],
      value: a1 ? 'on' : '',
    },
    {
      owner: 'Varesa' as const,
      path: ['Varesa', 'c4Diligent'],
      value: c4 ? 'on' : '',
    },
    {
      owner: 'Varesa' as const,
      path: ['Varesa', 'c4FpApex'],
      value: kablam && ctx.constellation('Varesa') >= 4 ? 'on' : '',
    },
  ]
}

function endApex(s: VaresaState) {
  s.apex = false
  s.apexToken++
}

/**
 * A normal attack string, its first press `windup` frames in: gcsim starts every other N1 6 frames
 * in, and in Fiery Passion no other press. `blessed` frames of the blessing are left for it: the
 * presses after them are her own string's
 */
function normalAttack(
  ctx: SimContext,
  count: number,
  blessed: number,
  windup: number
): ActionResult {
  const string = (c: SimContext, n: number, fiery: boolean, first: number) =>
    normalString(
      fiery ? varesaFieryNormals : varesaNormals,
      n,
      (i, d) =>
        c.hit(d, {
          path: ['normal', `${fiery ? 'fp' : ''}${i}`],
          tag: 'normal',
          element: 'electro',
          applies: true,
          icd: 'normal',
          label: fiery ? `Fiery Passion N${i + 1}` : `N${i + 1}`,
        }),
      c,
      (hit, i, step) => ({
        ...hit,
        windup: fiery ? (step ? 0 : -first) : i ? 0 : step ? -6 : -first,
      })
    )
  if (blessed <= 0) return string(ctx, count, false, windup)
  const presses = pressesWithin(
    ctx,
    varesaFieryNormals,
    count,
    blessed - 1 + windup
  )
  return joined(
    ctx,
    startDelays(string(ctx, presses, true, windup), 23, 5),
    count - presses,
    (c, n) => string(c, n, false, 6)
  )
}

/**
 * Charged attack: 69 frames, or 11 as a Follow-Up Strike (after a Rush), whose only shorter
 * cancel is into the plunge. Its hit pauses Varesa 6 frames (0.03 s halt + the 3.6-frame defense
 * halt); a following wait starts at the hit (gcsim's CanQueueAfter).
 */
function chargedAttack(ctx: SimContext, s: VaresaState): ActionResult {
  const fiery = s.blessed
  const followUp = clock(ctx) <= s.followUntil
  s.followUntil = -1
  s.lastCharged = true
  const hitmark = followUp ? 11 : 69
  const name = fiery ? 'Fiery Passion Charged Attack' : 'Charged Attack'
  ctx.hit(hitmark, {
    path: ['charged', fiery ? 'fpDmg' : 'dmg'],
    blunt: true,
    poiseDamage: fiery ? 120 : 80,
    tag: 'charged',
    element: 'electro',
    applies: true,
    icd: 'varesaCycle',
    nightsoul: true,
    label: followUp ? `${name} (Follow-Up Strike)` : name,
  })
  const into: ActionResult['framesInto'] = fiery
    ? {
        normal: 142,
        charged: 143,
        skill: 141,
        burst: 141,
        dash: 142,
        jump: 143,
        swap: 138,
        plunge: followUp ? 23 : 81,
        wait: hitmark,
      }
    : {
        normal: 142,
        charged: 141,
        skill: 142,
        burst: 143,
        dash: 143,
        jump: 143,
        swap: 139,
        plunge: followUp ? 20 : 77,
        wait: hitmark,
      }
  return pausedBy(
    ctx,
    { frames: 143, framesInto: into },
    { hitmarks: [hitmark], hitlag: [6] }
  )
}

export const kit = defineKit({
  // its short Burst: the Volcanic Kablam (30 Energy, in Apex Drive) still plays in a copy without its full Burst
  shortBurstVariant: 'apex',
  characterKey: 'Varesa',
  element: 'electro',
  source: `${GCSIM}/varesa`,
  // Riding the Night-Rainbow (skill 11112): 2 charges, 9 s each, recharging sequentially
  charges: () => ({ skill: 2 }),
  nightsoul(_ctx, s: VaresaState) {
    return { active: s.blessed, points: s.points, max: NS_MAX }
  },
  onNightsoulBurst(ctx) {
    ctx.buff('Varesa', ['Varesa', 'a4NsBurst'], '1', 1, 720, 2)
  },
  simOnlyBuffs: rotationBuffsOf('Varesa', { a1Rainbow: 0, c4Diligent: 4 }),
  init: (): VaresaState => ({
    points: 0,
    blessed: false,
    blessedUntil: 0,
    blessToken: 0,
    freeSkill: false,
    exitNS: false,
    followUntil: -1,
    apex: false,
    apexToken: 0,
    lastKablam: false,
    lastCharged: false,
    a1Until: -1,
    c4Until: -1,
  }),
  // In Fiery Passion (the blessing) her normal and charged attacks, Rush and plunges have frames
  // of their own; after a Rush her normal or charged attack is the quick Follow-Up Strike; in Apex
  // Drive her Q is the Volcanic Kablam
  variant(ctx, s: VaresaState, action) {
    // (act ends the blessing first at the action after a Fiery Passion plunge, a burst excepted)
    const fiery = s.blessed && !(s.exitNS && action.kind !== 'burst')
    const mode = 'Fiery Passion'
    switch (action.kind) {
      case 'normal':
      case 'charged':
        if (clock(ctx) <= s.followUntil)
          return fiery
            ? {
                key: 'fieryFollowUp',
                label: 'Fiery Passion Follow-Up Strike',
                mode,
              }
            : { key: 'followUp', label: 'Follow-Up Strike' }
        if (!fiery) return undefined
        return action.kind === 'normal'
          ? { key: 'fiery', label: 'Fiery Passion Normal Attack', mode }
          : { key: 'fiery', label: 'Fiery Passion Charged Attack', mode }
      case 'skill':
        return fiery
          ? { key: 'fiery', label: 'Fiery Passion Rush', mode }
          : undefined
      case 'plunge':
        return fiery
          ? { key: 'fiery', label: 'Fiery Passion Plunging Attack', mode }
          : undefined
      case 'burst':
        return s.apex
          ? { key: 'apex', label: 'Volcanic Kablam', mode: 'Apex Drive' }
          : undefined
      default:
        return undefined
    }
  },
  staminaCost: (ctx, s: VaresaState, action) =>
    action.kind === 'charged' && clock(ctx) <= s.followUntil ? 0 : undefined,
  act(ctx, s: VaresaState, action, previous) {
    // the blessing ends at the next action after a Fiery Passion plunge (a burst keeps it)
    if (s.exitNS && action.kind !== 'burst') exitBlessing(s)
    const lastKablam = s.lastKablam
    s.lastKablam = false
    const afterCharged = s.lastCharged
    s.lastCharged = false
    const fiery = s.blessed
    const c = ctx.constellation('Varesa')
    switch (action.kind) {
      case 'normal': {
        // Follow-Up Strike: pressing Normal Attack unleashes the quick charged attack instead
        // (gcsim's Attack() calls ChargeAttack while the follow-up status is active); the rest
        // of a grouped string then starts from N1 after the charged attack's cancel
        const blessed = fiery ? s.blessedUntil - clock(ctx) : 0
        if (clock(ctx) <= s.followUntil) {
          const count = action.count ?? 1
          const lead = chargedAttack(ctx, s)
          if (count > 1) s.lastCharged = false
          return ledString(ctx, lead, count, (c, n) =>
            normalAttack(c, n, blessed - 142, 6)
          )
        }
        // gcsim's windup, by how the first attack is reached: a normal attack (a Follow-Up
        // Strike leaves her in the charged attack's state), the Flying Kick or Volcanic Kablam
        const prev = previous?.kind
        let windup = 6
        if (fiery && prev === 'normal' && !afterCharged) windup = 0
        else if (prev === 'burst' && fiery !== lastKablam) windup = 4
        else if (prev === 'burst' && fiery) windup = 0
        return normalAttack(ctx, action.count ?? 1, blessed, windup)
      }
      case 'charged':
        return chargedAttack(ctx, s)
      case 'skill': {
        if (action.hold)
          ctx.note(
            'Varesa: a held Rush is modelled as a tap (gcsim has no hold).'
          )
        // a free Rush (the blessing's first, skill 11117) has no cooldown and spends no charge of 11112
        const free = s.freeSkill
        if (free) s.freeSkill = false
        if (s.apex) {
          endApex(s)
          s.apexLost = { at: ctx.now, why: 'rush' }
        }
        s.followUntil = clock(ctx) + FOLLOW_UP
        ctx.hit(fiery ? 2 : 5, {
          path: ['skill', fiery ? 'fpRushDmg' : 'rushDmg'],
          tag: 'skill',
          element: 'electro',
          applies: true,
          icd: 'varesaCycle',
          nightsoul: true,
          label: fiery ? 'Fiery Passion Rush' : 'Rush',
        })
        // its particles (2 or 3) on the hit, but not a free Rush's (kqmsim's particleCB)
        if (!free) particleMarker(ctx, fiery ? 2 : 5, 'Rush particles')
        // the Rush adds 20 points 5 frames in (it does not start the blessing)
        ctx.atCharacter('Varesa', 5, (c2) => gainPoints(c2, s, 20, false))
        // A1 Rainbow Crash: 5 s, spent by the next plunge impact (impactStates)
        s.a1Until = clock(ctx) + 300
        // the Rush pauses Varesa 4 frames on hit (gcsim's 3.6-frame defense halt)
        const result: ActionResult = pausedBy(
          ctx,
          {
            frames: fiery ? 52 : 43,
            framesInto: fiery
              ? {
                  normal: 23,
                  charged: 23,
                  skill: 22,
                  burst: 22,
                  dash: 38,
                  jump: 39,
                  swap: 21,
                }
              : {
                  normal: 22,
                  charged: 22,
                  burst: 22,
                  dash: 37,
                  jump: 37,
                  swap: 21,
                },
          },
          { hitmarks: [fiery ? 2 : 5], hitlag: [4] }
        )
        if (!free) result.cooldown = { key: 'skill', frames: RUSH_CD }
        return result
      }
      case 'burst': {
        // C4: a burst used with neither Fiery Passion nor Apex Drive gives Diligent Refinement
        // (15 s, spent by the next plunge impact); with either, this burst deals +100% DMG
        const c4Boost = c >= 4 && (fiery || s.apex)
        if (c >= 4 && !fiery && !s.apex) s.c4Until = clock(ctx) + 900
        // (a full Flying Kick right after Apex Drive was lost: why it is not the Kablam)
        const missed = !s.apex && kablamMissed(s, ctx.now)
        if (missed) ctx.note(missed)
        if (s.apex) {
          // Volcanic Kablam (a short burst, no cooldown): plunge damage at 42 frames, ends the apex.
          // C1: it gains Rainbow Crash itself (and spends it on its impact)
          if (c >= 1) s.a1Until = clock(ctx) + 300
          ctx.hit(42, {
            path: ['burst', 'volcanoDmg'],
            blunt: true,
            poiseDamage: 75,
            tag: 'plunge',
            element: 'electro',
            applies: true,
            icd: 'varesaCycle',
            nightsoul: true,
            label: 'Volcanic Kablam',
            states: impactStates(ctx, s, 42, true),
          })
          // C2: 11.5 Energy on its hit too (dump: its tag Special_Elemental_Burst is in the checker)
          if (c >= 2) flatEnergy(ctx, 42, 11.5, 'Varesa C2')
          ctx.at(42, () => endApex(s))
          s.lastKablam = true
          return {
            frames: 47,
            framesInto: { normal: 46, skill: 45, dash: 43, swap: 42 },
          }
        }
        // Flying Kick: 88 frames; its points (3 frames in) fill the gauge and start the blessing
        ctx.hit(88, {
          path: ['burst', fiery ? 'fpKickDmg' : 'kickDmg'],
          blunt: true,
          poiseDamage: fiery ? 150 : 100,
          tag: 'burst',
          element: 'electro',
          applies: true,
          icd: 'none',
          nightsoul: true,
          label: fiery ? 'Fiery Passion Flying Kick' : 'Flying Kick',
          states: [
            {
              owner: 'Varesa',
              path: ['Varesa', 'c4FpApex'],
              value: c4Boost ? 'on' : '',
            },
          ],
        })
        ctx.at(3, (c2) => gainPoints(c2, s, NS_MAX, true))
        return {
          cooldown: { key: 'burst', frames: 1080 },
          frames: 122,
          framesInto: { normal: 93, skill: 90, dash: 93, swap: 90, walk: 101 },
        }
      }
      case 'plunge': {
        // a plunge after a charged attack is the High Plunge; otherwise the Low Plunge
        if (!afterCharged)
          warnGroundPlunge(ctx, 'Varesa', previous, 'a Charged Attack ("CA P")')
        const variant = afterCharged
          ? fiery
            ? plunges.fieryHigh
            : plunges.high
          : fiery
            ? plunges.fieryLow
            : plunges.low
        ctx.hit(COLLISION_HITMARK, {
          path: ['plunging', 'dmg'],
          tag: 'plunge',
          element: 'electro',
          applies: false,
          durability: 0,
          icd: 'none',
          label: 'Plunge Collision',
        })
        ctx.hit(variant.hitmark, {
          path: ['plunging', variant.node],
          tag: 'plunge',
          element: 'electro',
          applies: true,
          icd: 'none',
          nightsoul: true,
          label: variant.label,
          states: impactStates(ctx, s, variant.hitmark, false),
        })
        // C2: 11.5 Energy as the ground impact hits
        if (c >= 2) flatEnergy(ctx, variant.hitmark, 11.5, 'Varesa C2')
        if (fiery) {
          // a Fiery Passion plunge spends the points; the blessing ends at the next action
          s.exitNS = true
          ctx.at(2, () => {
            s.points = 0
          })
        } else ctx.at(variant.hitmark, (c2) => gainPoints(c2, s, 25, true))
        // Apex Drive: at C2+, or in the blessing
        if (c >= 2 || fiery) startApex(ctx, s)
        // a following wait starts at the dash cancel (gcsim's CanQueueAfter)
        return {
          frames: variant.frames,
          framesInto: { ...variant.into, wait: variant.into.dash },
        }
      }
      case 'dash':
        return { frames: 20, framesInto: { jump: 4 } }
      case 'jump':
        return templateJump('girl', 'catalyst', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
  onSwapOut(_ctx, s: VaresaState) {
    s.lastCharged = false
    // a Fiery Passion plunge already spent her Nightsoul points (kqmsim OnRemoved -> clearNightsoulCB)
    if (s.exitNS) exitBlessing(s)
  },
  // Why a Q or E waited: her Flying Kick's cooldown (and what the Kablam needs), or a Rush charge
  waitNote: (s: VaresaState, action, now) =>
    action.kind === 'burst'
      ? (kablamMissed(s, now) ??
        "Varesa: her Q waited for the Flying Kick's 18 s cooldown. The Volcanic Kablam (30 Energy) does not wait: it needs Apex Drive, from a Fiery Passion plunge in the 2.3 s before it (a Rush in between ends it).")
      : action.kind === 'skill'
        ? 'Varesa: her E waited for a Rush charge. She has 2, each back 9 s after use, and only her first Rush in Fiery Passion is free.'
        : undefined,
  cooldownKey: (s: VaresaState, action) => {
    // the Volcanic Kablam (Apex Drive) is not on the burst's cooldown
    if (action.kind === 'burst') return s.apex ? undefined : 'burst'
    // a Rush waits for a charge unless the blessing's free Rush is still up (and not ending here)
    if (action.kind === 'skill')
      return s.freeSkill && !s.exitNS ? undefined : 'skill'
    return undefined
  },
})
