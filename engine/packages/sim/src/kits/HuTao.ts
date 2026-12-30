import { betaKits, partyHasAccord } from '../enlightened'
import type { SimContext, SimSnapshot } from '../types'
import { defineKit } from '../types'
import {
  airbornePlunge,
  enemyHitlag,
  GCSIM,
  hitParticles,
  type NormalHit,
  normalString,
  rotationBuffsOf,
  templateJump,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/hutao, main as of 2026-11-10. */
/* 7.4 Enlightened kit (beta 7.3.50 text, no reference sim yet): A1 in the stance, the 75%/50% A4,
 * C1 Umbra Papilionis, C2 Blood Blossom from normals, C6 at 50% HP, the single-target burst heal. */

/** Normal attack string (N1..N6): hitmarks, cancels and frames, as gcsim's default (no Paramita) */
const normals: NormalHit[] = [
  {
    hitmarks: [12],
    hitlag: [5],
    toNormal: 14,
    toCharged: 20,
    toAbil: 12,
    frames: 20,
  },
  {
    hitmarks: [9],
    hitlag: [5],
    toNormal: 12,
    toCharged: 16,
    toAbil: 9,
    frames: 16,
  },
  {
    hitmarks: [17],
    hitlag: [5],
    toNormal: 26,
    toCharged: 23,
    toAbil: 17,
    frames: 26,
  },
  {
    hitmarks: [22],
    hitlag: [5],
    toNormal: 29,
    toCharged: 31,
    toAbil: 22,
    frames: 31,
  },
  {
    hitmarks: [16, 26],
    hitlag: [2, 5],
    toNormal: 37,
    toCharged: 48,
    toAbil: 26,
    frames: 48,
  },
  {
    hitmarks: [23],
    hitlag: [6],
    toNormal: 72,
    toCharged: 72,
    toAbil: 23,
    frames: 72,
  },
]

/** The same string in Paramita Papilio (the 5th and 6th hits differ) */
const paramitaNormals: NormalHit[] = [
  normals[0],
  // (gcsim: Paramita N2 into a charged attack counts world time)
  { ...normals[1], normalizedInto: ['charged'] },
  normals[2],
  normals[3],
  {
    hitmarks: [15, 26],
    hitlag: [2, 5],
    toNormal: 36,
    toCharged: 48,
    toAbil: 26,
    frames: 48,
  },
  {
    hitmarks: [27],
    hitlag: [6],
    toNormal: 72,
    toCharged: 72,
    toAbil: 27,
    frames: 72,
  },
]

/** The sheet's normal nodes of each hit of the string (the 5th hit has two: '4' and '5') */
const normalNodes: string[][] = [['0'], ['1'], ['2'], ['3'], ['4', '5'], ['6']]

/** Paramita Papilio lasts 540 + 14 frames from the skill */
const PARAMITA = 540 + 14
/**
 * A Paramita charged attack extends the stance by 1.8 s while it lasts (gcsim's "pp slide"): the
 * extension is taken back when the attack ends, unless it is cancelled into her burst
 */
const PARAMITA_CA_EXTENSION = 108
/** The Paramita charged attack's animation (gcsim's AnimationLength) */
const PP_CHARGE_FRAMES = 42
/** A1 (Flutter By): the other members' CRIT Rate for 8 s, when the stance ends */
const A1_FRAMES = 8 * 60
/** Blood Blossom: a 570-frame debuff on the enemy (refreshed by each application); ticks every 240 */
const BB_DURATION = 570
const BB_INTERVAL = 240

/**
 * 7.4: her N2, N3 and N4 mark her for 0.7 s (from 6 to 12% into their animation, so about this many
 * frames from their start), and marked she goes from a walk straight into a Charged Attack
 */
const CHARGE_MARK = 48

type HuTaoHit = Parameters<SimContext['hit']>[1]

interface HuTaoState {
  /** Paramita Papilio ends at this frame (undefined: not up) */
  paramitaEnd?: number
  /** Her buffs as she entered the stance, the stance on: its ATK is taken from them */
  paramitaSnapshot?: SimSnapshot
  /** A1 is owed to the team (it is given when the stance ends) */
  a1Owed: boolean
  /** Blood Blossom is on the enemy (the latest application's `bbVersion`); its ticks run from `bbSrc` */
  bbLive: boolean
  bbVersion: number
  bbSrc: number
  /** The last normal attack string's last hit (0-based), while it is her last action */
  lastNormal?: number
  /** The mark of her last N2, N3 or N4 ends (her clock's frame) */
  chargeMarkEnd: number
  /** A Paramita charged attack's pending 1.8 s extension (its id; 0: none) */
  slide: number
  /** C6's 60 s cooldown ends */
  c6Ready: number
  /** Her clock's frame the next Paramita Papilio particles can drop */
  particleReady: number
  /** Enlightened A4: her HP was below 50% (leaving it keeps the 44% for 8 s) */
  a4Low: boolean
  /** C1 Accord: Umbra Papilionis stacks, and the stance's charged attacks so far */
  umbra: number
  umbraCharged: number
}

/** When Paramita ends for her next action: a Charged Attack's extension only lasts into the burst */
const paramitaEndFor = (s: HuTaoState) =>
  s.slide && s.paramitaEnd !== undefined
    ? s.paramitaEnd - PARAMITA_CA_EXTENSION
    : s.paramitaEnd

const inStance = (s: HuTaoState, t: number) =>
  s.paramitaEnd !== undefined && t < s.paramitaEnd

/** The stance's conditional, as the hit's own state (it stands at its snapshot and impact) */
const stanceState = (on: boolean) => ({
  owner: 'HuTao' as const,
  path: ['HuTao', 'GuideToAfterlifeVoyage'],
  value: on ? 'on' : '',
})

/**
 * A hit of hers. The stance is not a window on the sheet's conditional (it ends early on a swap,
 * and a window can't be cut): each hit carries it, as it is at the hit's frame, or at `at` (gcsim
 * snapshots the charged attack and the burst at the cast; carried as states here, since a stat
 * snapshot would not keep the hit's own states)
 */
function hitAt(
  ctx: SimContext,
  s: HuTaoState,
  delay: number,
  hit: HuTaoHit,
  at = delay
) {
  ctx.hit(delay, inStanceHit(s, hit, inStance(s, ctx.now + at)))
}

/**
 * A hit of hers with the stance's state, and in it the stance's ATK as it was when she entered it
 * (her Max HP then: the Skill's onStart sets it once in the game files, as its text says)
 */
const inStanceHit = (s: HuTaoState, hit: HuTaoHit, on: boolean): HuTaoHit => ({
  ...hit,
  states: [...(hit.states ?? []), stanceState(on)],
  ...(on &&
    s.paramitaSnapshot && {
      statSnapshots: [
        ...(hit.statSnapshots ?? []),
        {
          stat: 'atk',
          path: ['display', 'skill', 'atk'],
          level: 'total',
          buff: { owner: 'HuTao', path: stanceState(true).path },
          ...s.paramitaSnapshot,
        },
      ],
    }),
})

/** The charged attack's pending stance extension is taken back (gcsim's OnRemoved) */
function endSlide(c: SimContext, s: HuTaoState) {
  if (!s.slide) return
  s.slide = 0
  if (s.paramitaEnd === undefined) return
  const end = s.paramitaEnd - PARAMITA_CA_EXTENSION
  s.paramitaEnd = end
  if (c.now >= end) endStance(c, s, end)
  else c.at(end - c.now, (c2) => endStance(c2, s, end))
}

const A4_PATH = ['HuTao', 'SanguineRouge']
const A4_MID_PATH = ['HuTao', 'a4Below75']
const A1_PAPILIO_PATH = ['HuTao', 'a1Papilio']
const C6_PATH = ['HuTao', 'ButterflysEmbrace']
/** C1 Accord: Umbra Papilionis stacks, and the stance's charged attacks that still gain them */
const UMBRA_MAX = 3
const UMBRA_CHARGED = 3

/**
 * A4 (tracked HP): her Pyro DMG Bonus at 50% HP or less. Enlightened: 44%, kept 8 s after her HP
 * rises above it, else 33% at 75% or less
 */
function a4State(c: SimContext, s: HuTaoState, ratio: number) {
  if (!betaKits) return c.state('HuTao', A4_PATH, ratio <= 0.5 ? 'on' : '')
  const low = ratio <= 0.5
  c.state('HuTao', A4_PATH, low ? 'on' : '')
  if (s.a4Low && !low)
    c.buff('HuTao', A4_PATH, 'on', 0, 8 * 60, { hitlag: 'recipient' })
  s.a4Low = low
  c.state('HuTao', A4_MID_PATH, !low && ratio <= 0.75 ? 'on' : '')
}

/** C6 Accord: from 50% HP (not 25%), once per 30 s */
const c6Threshold = (c: SimContext) => (partyHasAccord(c.members) ? 0.5 : 0.25)

/** C6: 10 s of CRIT Rate as her HP drops to 25% or less, once per 60 s */
function c6(c: SimContext, s: HuTaoState) {
  if (c.constellation('HuTao') < 6 || c.now < s.c6Ready) return
  s.c6Ready = c.now + (partyHasAccord(c.members) ? 1800 : 3600)
  c.buff('HuTao', C6_PATH, 'on', 0, 600, { hitlag: 'recipient' })
}

/** Enlightened A1: the Enlightened members' CRIT Rate while the stance is up */
const a1Papilio = (c: SimContext, on: boolean) => {
  if (betaKits) c.state('HuTao', A1_PAPILIO_PATH, on ? 'on' : '')
}

/**
 * Blood Blossom is applied (its ticks restart if it was off). (gcsim: an enemy status refreshed to
 * 570 frames, extended by enemy hitlag and active on its expiry frame; ticks on the enemy queue.)
 */
function applyBB(c: SimContext, s: HuTaoState) {
  if (!s.bbLive) {
    s.bbSrc = c.now
    c.atEnemy(BB_INTERVAL, bbTick(s, c.now))
  }
  s.bbLive = true
  const version = ++s.bbVersion
  c.atEnemy(BB_DURATION + 1, () => {
    if (s.bbVersion === version) s.bbLive = false
  })
}

const bbTick = (s: HuTaoState, src: number) => (c: SimContext) => {
  if (src !== s.bbSrc || !s.bbLive) return
  c.hit(
    0,
    inStanceHit(
      s,
      {
        characterKey: 'HuTao',
        path: ['skill', 'dmg'],
        tag: 'skill',
        element: 'pyro',
        applies: true,
        icd: 'none',
        label: 'Blood Blossom',
      },
      inStance(s, c.now)
    )
  )
  c.atEnemy(BB_INTERVAL, bbTick(s, src))
}

/** The stance ends (by time: A1 is given now, unless a swap already ended it) */
function endStance(c: SimContext, s: HuTaoState, end: number) {
  if (s.paramitaEnd !== end) return
  s.paramitaEnd = undefined
  a1Papilio(c, false)
  s.umbra = 0
  if (s.a1Owed) {
    s.a1Owed = false
    c.buff('HuTao', ['HuTao', 'FlutterBy'], 'on', 0, A1_FRAMES, {
      hitlag: 'recipient',
    })
  }
}

/** The charged attack's dash and jump frames after a normal string ending in hit `last` */
function ppChargeCancels(last: number | undefined): {
  dash: number
  jump: number
} {
  switch (last) {
    case 0:
      return { dash: 1, jump: 2 }
    case 1:
      return { dash: 4, jump: 5 }
    case 2:
      return { dash: 2, jump: 2 }
    default:
      // no normal before it, or N4, N5; gcsim has no cancel after N6 (taken as N5's)
      return { dash: 3, jump: 3 }
  }
}

/** kqmsim's plunges (internal/characters/hutao/plunge.go): hitmark, collision hitmark, frames */
const PLUNGES = {
  plain: {
    low: {
      hitmark: 44,
      collision: 38,
      frames: 75,
      into: { normal: 58, skill: 59, burst: 59, jump: 74, swap: 61 },
    },
    high: {
      hitmark: 45,
      collision: 38,
      frames: 76,
      into: { normal: 59, skill: 60, burst: 60, swap: 64 },
    },
  },
  stance: {
    low: {
      hitmark: 45,
      collision: 39,
      frames: 75,
      into: { normal: 58, skill: 58, burst: 58, swap: 61 },
    },
    high: {
      hitmark: 46,
      collision: 39,
      frames: 77,
      into: { normal: 60, skill: 59, burst: 59, swap: 63 },
    },
  },
} as const

export const kit = defineKit({
  characterKey: 'HuTao',
  element: 'pyro',
  source: `${GCSIM}/hutao`,
  plungeHeights: true,
  simOnlyBuffs: rotationBuffsOf('HuTao', {}, { c1Umbra: 1, c2BloodBlossom: 2 }),
  init: (): HuTaoState => ({
    a1Owed: false,
    bbLive: false,
    bbVersion: 0,
    bbSrc: -1,
    chargeMarkEnd: -1,
    slide: 0,
    c6Ready: 0,
    particleReady: -1e9,
    a4Low: false,
    umbra: 0,
    umbraCharged: 0,
  }),
  // Tracked HP decides A4 and C6 from the start: starting at 25% or less counts as the drop
  onStart(ctx, s: HuTaoState) {
    const ratio = ctx.hpRatio('HuTao')
    if (ratio === undefined) return
    a4State(ctx, s, ratio)
    ctx.state('HuTao', C6_PATH, '')
    if (ratio <= c6Threshold(ctx)) c6(ctx, s)
  },
  onHpChange(ctx, s: HuTaoState, change) {
    if (change.characterKey !== 'HuTao') return
    a4State(ctx, s, change.after)
    const threshold = c6Threshold(ctx)
    if (
      change.kind === 'drain' &&
      change.before > threshold &&
      change.after <= threshold
    )
      c6(ctx, s)
  },
  // In Paramita Papilio her normal attack string (5th and 6th hits), charged attack and plunge
  // have frames of their own. (A Paramita charged attack's extension is taken back first, as act
  // does, unless the action is the burst)
  variant(ctx, s: HuTaoState, action) {
    if (
      action.kind !== 'normal' &&
      action.kind !== 'charged' &&
      action.kind !== 'plunge'
    )
      return undefined
    const end = paramitaEndFor(s)
    if (end === undefined || ctx.now >= end) return undefined
    const mode = 'Paramita Papilio'
    return action.kind === 'normal'
      ? { key: 'paramita', label: 'Normal Attack', mode }
      : action.kind === 'charged'
        ? { key: 'paramita', label: 'Charged Attack', mode }
        : { key: 'paramita', label: 'Plunging Attack', mode }
  },
  chargesFromWalk: (ctx, s: HuTaoState) =>
    s.lastNormal !== undefined &&
    ctx.characterFrame('HuTao') <= s.chargeMarkEnd,
  staminaCost(ctx, s: HuTaoState, action) {
    const end = paramitaEndFor(s)
    return action.kind === 'charged' &&
      ctx.constellation('HuTao') >= 1 &&
      end !== undefined &&
      ctx.now < end
      ? 0
      : undefined
  },
  act(ctx, s: HuTaoState, action, previous) {
    const cons = ctx.constellation('HuTao')
    // the next action ends a Paramita charged attack: its extension stays only into the burst
    if (s.slide) {
      if (action.kind === 'burst') s.slide = 0
      else endSlide(ctx, s)
    }
    const stanceNow = inStance(s, ctx.now)
    const accord = partyHasAccord(ctx.members)
    switch (action.kind) {
      case 'normal': {
        const count = action.count ?? 1
        // C1 Accord: a stack per Normal Attack in the stance, until its 3rd charged attack
        if (accord && cons >= 1 && stanceNow && s.umbraCharged < UMBRA_CHARGED)
          s.umbra = Math.min(UMBRA_MAX, s.umbra + count)
        const table = stanceNow ? paramitaNormals : normals
        // (each hit's element and stance as it lands: see onBeforeHit)
        const result = normalString(
          table,
          count,
          (i, d, j) =>
            ctx.hit(d, {
              path: ['normal', normalNodes[i][j]],
              tag: 'normal',
              element: 'physical',
              applies: true,
              icd: 'normal',
              label: `N${i + 1}${j ? ` (hit ${j + 1})` : ''}`,
            }),
          ctx
        )
        // (the string's own counter: a written "N1 N1" ends on its N2)
        const last = result.normalStarts?.at(-1)
        s.lastNormal = last?.index
        s.chargeMarkEnd = -1
        if (betaKits && last && last.index >= 1 && last.index <= 3)
          ctx.at(last.offset, (c2) => {
            s.chargeMarkEnd = c2.characterFrame('HuTao') + CHARGE_MARK
          })
        return result
      }
      case 'charged': {
        const last = s.lastNormal
        s.lastNormal = undefined
        // C1 Accord: the charged attack consumes every Umbra Papilionis stack
        const umbra =
          accord && cons >= 1 && s.umbra
            ? {
                states: [
                  {
                    owner: 'HuTao' as const,
                    path: ['HuTao', 'c1Umbra'],
                    value: `${s.umbra}`,
                  },
                ],
              }
            : {}
        s.umbra = 0
        if (stanceNow) s.umbraCharged++
        if (stanceNow) {
          // Paramita charged attack: snapshotted at the cast, it lands 3 frames in and applies
          // Blood Blossom; the stance is extended by 1.8 s while it lasts (see endSlide)
          const end = s.paramitaEnd! + PARAMITA_CA_EXTENSION
          s.paramitaEnd = end
          ctx.at(end - ctx.now, (c2) => endStance(c2, s, end))
          const slide = ++s.slide
          ctx.atCharacter('HuTao', PP_CHARGE_FRAMES + 1, (c2) => {
            if (s.slide === slide) endSlide(c2, s)
          })
          hitAt(
            ctx,
            s,
            3,
            {
              path: ['charged', 'dmg'],
              tag: 'charged',
              element: 'pyro',
              applies: true,
              icd: 'PoleExtraAttack',
              label: 'Paramita Charged Attack',
              ...umbra,
            },
            0
          )
          enemyHitlag(ctx, 3)
          ctx.at(3, (c2) => applyBB(c2, s))
          const cancels = ppChargeCancels(last)
          return {
            frames: PP_CHARGE_FRAMES,
            framesInto: {
              burst: 33,
              dash: cancels.dash,
              jump: cancels.jump,
              wait: 1,
            },
          }
        }
        hitAt(ctx, s, 19, {
          path: ['charged', 'dmg'],
          tag: 'charged',
          element: 'physical',
          applies: true,
          icd: 'PoleExtraAttack',
          label: 'Charged Attack',
          ...umbra,
        })
        enemyHitlag(ctx, 19)
        // (gcsim's count sheet; its kit has a Skill at 60, a Dash and a Jump at the hit)
        return {
          frames: 62,
          framesInto: {
            normal: 57,
            skill: 53,
            burst: 54,
            dash: 26,
            jump: 24,
            wait: 19,
          },
        }
      }
      case 'plunge': {
        s.lastNormal = undefined
        // kqmsim's Xianyun-assisted plunges, low and high (a plain P is the low one); in the stance
        // Pyro and a frame later. After the airborne jump the high plunge starts later than the low
        const high = action.height === 'high'
        const p = PLUNGES[stanceNow ? 'stance' : 'plain'][high ? 'high' : 'low']
        const lead =
          high &&
          previous?.kind === 'jump' &&
          ctx.hasBuff('Xianyun', ['Xianyun', '_airborne'])
            ? airbornePlunge('polearm', 'high') -
              airbornePlunge('polearm', 'low')
            : 0
        const elementAt = (delay: number) =>
          inStance(s, ctx.now + delay) ? 'pyro' : 'physical'
        const mode = stanceNow ? ' (Paramita Papilio)' : ''
        if (action.collision)
          hitAt(ctx, s, lead + p.collision, {
            path: ['plunging', 'dmg'],
            tag: 'plunge',
            element: elementAt(lead + p.collision),
            icd: 'none',
            label: `Plunge Collision${mode}`,
            weight: action.collision,
          })
        hitAt(ctx, s, lead + p.hitmark, {
          path: ['plunging', high ? 'high' : 'low'],
          tag: 'plunge',
          element: elementAt(lead + p.hitmark),
          applies: true,
          icd: 'none',
          label: `${high ? 'High' : 'Low'} Plunge${mode}`,
        })
        return {
          frames: lead + p.frames,
          framesInto: Object.fromEntries(
            Object.entries(p.into).map(([k, v]) => [k, lead + v])
          ),
        }
      }
      case 'skill': {
        s.lastNormal = undefined
        // Paramita Papilio: the stance, and 30% of her current HP drained (tracked HP only; its
        // 0-damage attack is not modelled)
        const end = ctx.now + PARAMITA
        s.paramitaEnd = end
        const entered = ctx.snapshot('HuTao')
        const stance = stanceState(true)
        s.paramitaSnapshot = {
          ...entered,
          states: [
            ...(entered.states ?? []).filter(
              (x) => x.path.join('.') !== stance.path.join('.')
            ),
            stance,
          ],
        }
        s.a1Owed = true
        s.umbra = 0
        s.umbraCharged = 0
        a1Papilio(ctx, true)
        ctx.at(PARAMITA, (c2) => endStance(c2, s, end))
        if (ctx.healthTracked) ctx.drainHp('HuTao', 0.3, 0, { ofCurrent: true })
        else
          ctx.note(
            'HuTao: HP is not tracked: A4 (50% HP or less), the low-HP Spirit Soother and C6 follow the team conditionals.'
          )
        return {
          cooldown: { key: 'skill', frames: 960, delay: 14 },
          frames: 52,
          framesInto: { normal: 29, burst: 28, dash: 37, jump: 37 },
        }
      }
      case 'burst': {
        s.lastNormal = undefined
        // 50% HP or less at the cast (tracked HP): the low-HP damage and regeneration, and A4 as
        // it is at the cast (its heal lands on the same frame as the hit)
        const hp = ctx.hpRatio('HuTao')
        const low = (hp ?? 1) <= 0.5
        hitAt(
          ctx,
          s,
          66,
          {
            path: ['burst', low ? 'lowHpDmg' : 'dmg'],
            tag: 'burst',
            element: 'pyro',
            applies: true,
            durability: 50,
            icd: 'none',
            label: low ? 'Spirit Soother (Low HP)' : 'Spirit Soother',
            ...(hp !== undefined
              ? {
                  states: betaKits
                    ? [A4_PATH, A4_MID_PATH].map((path) => ({
                        owner: 'HuTao' as const,
                        path,
                        value: ctx.hasBuff('HuTao', path) ? 'on' : '',
                      }))
                    : [
                        {
                          owner: 'HuTao' as const,
                          path: A4_PATH,
                          value: low ? 'on' : '',
                        },
                      ],
                }
              : {}),
          },
          0
        )
        // Accord: a single opponent hit heals 200%, the second half 0.5 s after the hit (game files)
        if (ctx.healthTracked)
          for (const delay of accord ? [66, 66 + 30] : [66])
            ctx.hit(delay, {
              path: ['_heal', 'burst', low ? 'lowHpRegen' : 'regen'],
              tag: 'other',
              element: 'physical',
              healTargets: ['HuTao'],
              label: 'Spirit Soother (Heal)',
            })
        // C2: the burst applies Blood Blossom
        if (cons >= 2) ctx.at(66, (c2) => applyBB(c2, s))
        return {
          cooldown: { key: 'burst', frames: 900, delay: 62 },
          frames: 98,
          framesInto: { normal: 97, skill: 97, swap: 95 },
        }
      }
      case 'dash':
        s.lastNormal = undefined
        return { frames: 20, framesInto: { jump: 4 } }
      case 'jump':
        s.lastNormal = undefined
        // (her body's jump: 31 frames, 34 after a dash)
        return templateJump('girl', 'polearm', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
  // (gcsim: Paramita is a hitlag-extended buff: her hitlag pushes its end back)
  onHitlag(ctx, s: HuTaoState, frames) {
    if (!frames || !inStance(s, ctx.now)) return
    const end = s.paramitaEnd! + frames
    s.paramitaEnd = end
    ctx.at(end - ctx.now, (c2) => endStance(c2, s, end))
  },
  // A Normal Attack hit is Pyro, with the stance's ATK, while Paramita is up as it lands (gcsim's
  // Snapshot): a string that starts in the stance and outlasts it ends Physical
  onBeforeHit(ctx, s: HuTaoState, hit) {
    if (hit.characterKey !== 'HuTao') return
    // C2 Accord: Normal and Charged Attacks on an opponent with Blood Blossom
    if (
      (hit.path[0] === 'normal' || hit.path[0] === 'charged') &&
      ctx.constellation('HuTao') >= 2 &&
      partyHasAccord(ctx.members)
    )
      hit.states = [
        ...(hit.states ?? []),
        {
          owner: 'HuTao',
          path: ['HuTao', 'c2BloodBlossom'],
          value: s.bbLive ? 'on' : '',
        },
      ]
    if (hit.path[0] !== 'normal') return
    const on = inStance(s, ctx.now)
    Object.assign(hit, inStanceHit(s, hit, on))
    if (on) hit.element = 'pyro'
  },
  onHit(ctx, s: HuTaoState, hit) {
    // C2 Accord: her Normal Attacks in the stance apply Blood Blossom
    if (
      hit.characterKey === 'HuTao' &&
      hit.path[0] === 'normal' &&
      inStance(s, ctx.now) &&
      ctx.constellation('HuTao') >= 2 &&
      partyHasAccord(ctx.members)
    )
      applyBB(ctx, s)
    // game files' drop: a Normal or Charged Attack hit in Paramita Papilio drops 2 particles and 1
    // more half the time, then 5 s of cooldown on her clock (gcsim's particleCB)
    if (
      hit.characterKey === 'HuTao' &&
      (hit.path[0] === 'normal' || hit.path[0] === 'charged') &&
      inStance(s, ctx.now)
    )
      s.particleReady = hitParticles(ctx, 'HuTao', s.particleReady, 300, 2.5)
  },
  onSwapOut(ctx, s: HuTaoState) {
    // a swap ends the stance (and gives A1 to the team); her last normal no longer counts
    s.lastNormal = undefined
    s.slide = 0
    if (s.paramitaEnd === undefined) return
    s.paramitaEnd = undefined
    a1Papilio(ctx, false)
    s.umbra = 0
    if (s.a1Owed) {
      s.a1Owed = false
      ctx.buff('HuTao', ['HuTao', 'FlutterBy'], 'on', 0, A1_FRAMES, {
        hitlag: 'recipient',
      })
    }
  },
})
