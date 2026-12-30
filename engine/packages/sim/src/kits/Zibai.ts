import { HARMONY_MARK, REACTION_MARK } from '../lunarCrystallize'
import type { SimContext } from '../types'
import { defineKit } from '../types'
import {
  GCSIM,
  hitParticles,
  joined,
  layered,
  type NormalHit,
  normalString,
  pausedBy,
  pressesWithin,
  rotationBuffsOf,
  templateJump,
  withHitlag,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/zibai, main as of 2026-11-10. */

/*
 * Constellations (gcsim cons.go): C1 100 Radiance at entry, 5 Strides, +220% on the first Stride's
 * 2nd hit; C2 +30% Lunar-Crystallize DMG for the party while in the mode (A1's Stride bonus grows
 * in the sheet); C4 keeps her normal sequence while in the mode, and a Stride that hits makes the
 * next N4's Lunar-Crystallize hit deal 250%; C6 gains Radiance 50% faster, and a Stride spends all
 * of it, elevating her Lunar-Crystallize DMG by 1.6% per point above 70 for 3 s.
 */

const zibaiNormals: NormalHit[] = [
  {
    hitmarks: [11],
    hitlag: [5],
    toNormal: 18,
    toCharged: 21,
    toAbil: 11,
    frames: 40,
  },
  {
    hitmarks: [12],
    hitlag: [5],
    toNormal: 18,
    toCharged: 36,
    toAbil: 12,
    frames: 36,
  },
  {
    hitmarks: [17, 27],
    hitlag: [5, 1],
    toNormal: 40,
    toCharged: 45,
    toAbil: 27,
    into: { walk: 40 },
    frames: 45,
  },
  {
    hitmarks: [27],
    hitlag: [6],
    toNormal: 57,
    toCharged: 67,
    toAbil: 27,
    frames: 67,
  },
]

/** In Lunar Phase Shift, the same frames: only N3's 2nd hit pauses longer */
const shiftNormals = zibaiNormals.map((row, i) =>
  i === 2 ? { ...row, hitlag: [5, 2] } : row
)

/** Lunar Phase Shift, on her clock. The mode, its Radiance and its buffs follow the game files */
interface ZibaiState {
  /** Frames the mode began and ends (its last), undefined out of it */
  modeStart: number
  modeEnd?: number
  /** Identifies one mode, and one plan of its end: the timers of another do nothing */
  mode: number
  endPlan: number
  radiance: number
  /** Last frame radiance was settled (the mode adds 5 every 0.5 s) */
  radianceAt: number
  /** How much of a gain she gets (C6: 1.5) */
  rate: number
  strides: number
  /** The last radiance from a normal hit and from Lunar-Crystallize (0.5 s and 4 s ICDs) */
  normalIcd: number
  lcrIcd: number
  /** C4: her own normal sequence (it does not reset while in the mode), and Scattermoon Splendor */
  seq: number
  splendor: boolean
  /** Her clock's frame the next Lunar Phase Shift particle can drop */
  particleUntil: number
}

const modeFrames = 900
const zibaiMaxStrides = (c: number) => (c >= 1 ? 5 : 4)
/** Her hits in the mode that can drop a particle: Normal Attacks (and N4's gleam) and Strides */
const PARTICLE_HITS = new Set([
  'shift1Dmg',
  'shift2Dmg',
  'shift3Dmg',
  'shift4Dmg',
  'shift4GleamDmg',
  'stride1Dmg',
  'stride2Dmg',
])

/** Her own clock: hitlag holds it */
const clock = (ctx: SimContext) => ctx.characterFrame('Zibai')

const inMode = (ctx: SimContext, s: ZibaiState) =>
  s.modeEnd !== undefined && clock(ctx) <= s.modeEnd

/** Radiance at frame `t` of her clock, and the last tick before it */
function radianceAt(s: ZibaiState, t: number) {
  if (s.modeEnd === undefined) return { radiance: 0, tick: t }
  const ticks = Math.max(
    0,
    Math.floor((Math.min(t, s.modeEnd) - s.radianceAt) / 30)
  )
  return {
    radiance: Math.min(100, s.radiance + ticks * 5 * s.rate),
    tick: s.radianceAt + ticks * 30,
  }
}

function settle(ctx: SimContext, s: ZibaiState) {
  const { radiance, tick } = radianceAt(s, clock(ctx))
  s.radiance = radiance
  s.radianceAt = tick
}

function enterMode(ctx: SimContext, s: ZibaiState) {
  const c = ctx.constellation('Zibai')
  s.mode++
  s.modeStart = s.radianceAt = clock(ctx)
  s.radiance = c >= 1 ? 100 : 0
  s.strides = 0
  if (c >= 2) ctx.state('Zibai', ['Zibai', 'c2ShiftMode'], 'on')
  keepMode(ctx, s, modeFrames)
}

/** The mode lasts `left` more frames of her clock */
function keepMode(ctx: SimContext, s: ZibaiState, left: number) {
  s.modeEnd = clock(ctx) + left
  const plan = ++s.endPlan
  ctx.atCharacter('Zibai', left + 1, (c) => {
    if (s.endPlan === plan) leaveMode(c, s)
  })
}

function leaveMode(ctx: SimContext, s: ZibaiState) {
  if (s.modeEnd === undefined) return
  s.modeEnd = undefined
  s.endPlan++
  s.radiance = 0
  const { mode } = s
  // C4's Splendor and C2's buff stay another second, unless the mode starts again by then
  ctx.at(60, () => {
    if (s.mode === mode) s.splendor = false
  })
  if (ctx.constellation('Zibai') < 2) return
  // (C2 renews its 2.5 s on the party every 2 s until then)
  const renewed = (clock(ctx) + 60 - s.modeStart) % 120
  ctx.at(60 - renewed + 150, (c) => {
    if (s.mode === mode) c.state('Zibai', ['Zibai', 'c2ShiftMode'], '')
  })
}

export const kit = defineKit({
  characterKey: 'Zibai',
  moonsign: 1,
  element: 'geo',
  source: `${GCSIM}/zibai`,
  // (C4: her string goes on after other actions in the mode)
  chargesFreely: (ctx, s: ZibaiState) =>
    ctx.constellation('Zibai') >= 4 && s.seq > 0,
  simOnlyBuffs: rotationBuffsOf('Zibai', { c4Splendor: 4 }),
  init: (): ZibaiState => ({
    modeStart: 0,
    mode: 0,
    endPlan: 0,
    radiance: 0,
    radianceAt: 0,
    strides: 0,
    normalIcd: -1e9,
    lcrIcd: -1e9,
    rate: 1,
    seq: 0,
    splendor: false,
    particleUntil: -1e9,
  }),
  actionReadyAt: (ctx, s: ZibaiState, action) =>
    action.kind === 'skill' &&
    inMode(ctx, s) &&
    radianceAt(s, clock(ctx)).radiance < 70
      ? ctx.now + 1
      : ctx.now,
  // In Lunar Phase Shift her E is Spirit Steed's Stride (its own frames); her normal and charged
  // attacks keep their frames there
  variant: (ctx, s: ZibaiState, action) =>
    action.kind === 'skill' && inMode(ctx, s)
      ? {
          key: 'stride',
          label: "Spirit Steed's Stride",
          mode: 'Lunar Phase Shift',
        }
      : undefined,
  act(ctx, s: ZibaiState, action, previous) {
    const shifted = inMode(ctx, s)
    const c = ctx.constellation('Zibai')
    s.rate = c >= 6 ? 1.5 : 1
    settle(ctx, s)
    // gcsim resets the normal sequence on any other action, except (C4) while in the mode; an
    // E that starts the mode counts as in it
    if (
      action.kind !== 'normal' &&
      !(c >= 4 && (shifted || action.kind === 'skill'))
    )
      s.seq = 0
    switch (action.kind) {
      case 'normal': {
        // C4: her own sequence (the engine's resets on every other action)
        const seqCtx =
          c >= 4
            ? layered(ctx, {
                normalSequence: (length, count) => {
                  const first = s.seq % length
                  s.seq = (first + count) % length
                  // (the engine's brought to hers: what a Charged Attack may follow)
                  const at = ctx.normalSequence(length, 0)
                  ctx.normalSequence(length, (first - at + length) % length)
                  return ctx.normalSequence(length, count)
                },
              })
            : ctx
        const count = action.count ?? 1
        const plain = (c2: SimContext, n: number) =>
          normalString(
            zibaiNormals,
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
        if (!shifted) return plain(seqCtx, count)
        const shifts = pressesWithin(
          seqCtx,
          shiftNormals,
          count,
          s.modeEnd! - clock(ctx)
        )
        const string = normalString(
          shiftNormals,
          shifts,
          (i, d, j) => {
            ctx.hit(d, {
              path: ['skill', `shift${i + 1}Dmg`],
              tag: 'normal',
              element: 'geo',
              applies: true,
              icd: 'normal',
              label: `Phase Shift N${i + 1}${j ? ` (hit ${j + 1})` : ''}`,
            })
            // the 4th hit's extra Lunar-Crystallize hit (Ascendant Gleam), 20 frames later
            if (i === 3 && ctx.moonsign >= 2)
              ctx.hit(d + 20, {
                path: ['skill', 'shift4GleamDmg'],
                tag: 'directLunarCrystallize',
                element: 'geo',
                // (Geo 25, ICD none: it can react)
                applies: true,
                label: 'Phase Shift N4 (Lunar-Crystallize)',
              })
          },
          seqCtx
        )
        return joined(seqCtx, string, count - shifts, plain)
      }
      case 'charged': {
        for (let j = 0; j < 2; j++)
          ctx.hit(32, {
            path: shifted ? ['skill', 'shiftCaDmg'] : ['charged', 'dmg'],
            tag: 'charged',
            element: shifted ? 'geo' : 'physical',
            applies: true,
            icd: 'normal',
            label: shifted ? 'Phase Shift Charged Attack' : 'Charged Attack',
          })
        return pausedBy(
          ctx,
          {
            frames: 72,
            framesInto: { skill: 70, burst: 70, dash: 32, jump: 32, swap: 69 },
          },
          { hitmarks: [32], hitlag: [8] }
        )
      }
      case 'skill': {
        if (!shifted) {
          // Heaven and Earth Made Manifest: the Lunar Phase Shift mode
          ctx.at(18, (c2) => enterMode(c2, s))
          // gcsim's zero-damage hit where the mode starts (also C1's first-Stride reset)
          ctx.hit(18, {
            path: ['skill', 'castDmg'],
            tag: 'other',
            element: 'physical',
            label: 'Lunar Phase Shift (0 DMG)',
            damage: false,
          })
          ctx.buff('Zibai', ['Zibai', 'a1Moonfall'], 'on', 18, 240, {
            hitlag: 'recipient',
          })
          if (c >= 1)
            // the first Stride's 2nd hit of this mode: +220% (see `countedBuffs`)
            ctx.note('Zibai C1: the first Stride of each mode gets +220%.')
          return {
            frames: 52,
            framesInto: {
              normal: 28,
              skill: 28,
              burst: 29,
              dash: 27,
              jump: 27,
              swap: 52,
              walk: 41,
            },
            cooldown: { key: 'skill', frames: 1080, delay: 18 },
          }
        }
        // Spirit Steed's Stride: 70 radiance
        if (s.radiance < 70)
          return {
            frames: 0,
            failed: `Zibai: not enough Phase Shift Radiance for Stride (${s.radiance}/70)`,
          }
        // C6: spend all of it; each point above 70 elevates her Lunar-Crystallize DMG by 1.6%
        // for 3 s (on her hitlag clock)
        if (c >= 6) {
          const points = Math.min(30, Math.round(s.radiance - 70))
          ctx.buff(
            'Zibai',
            ['Zibai', 'c6Point'],
            points ? `${points}` : '',
            0,
            180,
            { hitlag: 'recipient' }
          )
          s.radiance = 0
        } else s.radiance -= 70
        s.strides++
        ctx.hit(30, {
          path: ['skill', 'stride1Dmg'],
          tag: 'skill',
          element: 'geo',
          applies: true,
          label: "Spirit Steed's Stride (1st)",
        })
        ctx.hit(36, {
          path: ['skill', 'stride2Dmg'],
          tag: 'directLunarCrystallize',
          element: 'geo',
          label: "Spirit Steed's Stride (2nd, Lunar-Crystallize)",
        })
        // the last Stride's first hit ends the mode, and any 2nd hit resets the 4 s between gains
        // from Lunar-Crystallize
        if (s.strides >= zibaiMaxStrides(c))
          ctx.at(30, (c2) => leaveMode(c2, s))
        ctx.at(36, () => {
          s.lcrIcd = -1e9
        })
        for (const t of [30, 36])
          ctx.hit(t, {
            path: ['_marker', 'hitlag'],
            tag: 'other',
            element: 'physical',
            animationPause: 2,
            label: 'Stride hitlag',
          })
        return withHitlag(
          {
            frames: 61,
            framesInto: {
              normal: 45,
              skill: 54,
              burst: 45,
              dash: 42,
              jump: 43,
              swap: 61,
            },
          },
          { hitmarks: [30, 34], hitlag: [2, 2] }
        )
      }
      case 'burst': {
        ctx.hit(95, {
          path: ['burst', 'skill1Dmg'],
          tag: 'burst',
          element: 'geo',
          applies: true,
          label: 'Burst',
        })
        ctx.hit(95, {
          path: ['burst', 'skill2Dmg'],
          tag: 'directLunarCrystallize',
          element: 'geo',
          label: 'Burst (Lunar-Crystallize)',
        })
        // the mode lasts 1.7 s longer, but no more than its 15 s from now
        if (shifted)
          keepMode(ctx, s, Math.min(modeFrames, s.modeEnd! - clock(ctx) + 102))
        return {
          cooldown: { key: 'burst', frames: 900 },
          frames: 103,
          framesInto: {
            normal: 97,
            skill: 98,
            dash: 98,
            jump: 99,
            swap: 96,
          },
        }
      }
      case 'dash':
        return { frames: 22, framesInto: { jump: 3 } }
      case 'jump':
        return templateJump('lady', 'sword', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
  // Stride (in the mode) has no cooldown: it is gated by radiance
  cooldownKey: (s: ZibaiState, action) =>
    action.kind === 'burst'
      ? 'burst'
      : action.kind === 'skill' && s.modeEnd === undefined
        ? 'skill'
        : undefined,
  onHit(ctx, s: ZibaiState, hit) {
    // A1 Selenic Descent: also on any Moondrift Harmony
    if (hit.path[0] === HARMONY_MARK[0] && hit.path[1] === HARMONY_MARK[1])
      ctx.buff('Zibai', ['Zibai', 'a1Moonfall'], 'on', 0, 240, {
        hitlag: 'recipient',
      })
    if (hit.characterKey === 'Zibai' && ctx.constellation('Zibai') >= 4) {
      // C4: a Stride that hits gives Scattermoon Splendor; the next N4 Lunar-Crystallize hit uses
      // it up for 250%
      if (hit.path[1] === 'stride1Dmg' || hit.path[1] === 'stride2Dmg')
        s.splendor = true
      else if (hit.path[1] === 'shift4GleamDmg' && s.splendor) {
        s.splendor = false
        hit.states = [
          ...(hit.states ?? []),
          { owner: 'Zibai', path: ['Zibai', 'c4Splendor'], value: 'on' },
        ]
      }
    }
    if (!inMode(ctx, s)) return
    settle(ctx, s)
    const now = clock(ctx)
    // game files' Zibai_Elemball_Drop: a Normal Attack or Skill hit in the mode drops 1 particle,
    // then 2 s of cooldown on her clock (no chance roll; kqmsim's 67% is not in them)
    if (hit.characterKey === 'Zibai' && PARTICLE_HITS.has(hit.path[1] ?? ''))
      s.particleUntil = hitParticles(ctx, 'Zibai', s.particleUntil, 120, 1)
    // +5 radiance per Phase Shift normal hit (30-frame ICD), +35 per Lunar-Crystallize
    // reaction with Ascendant Gleam (240-frame ICD, reset by Stride)
    if (
      hit.characterKey === 'Zibai' &&
      /^shift\dDmg$/.test(hit.path[1] ?? '') &&
      now - s.normalIcd > 30
    ) {
      s.radiance = Math.min(100, s.radiance + 5 * s.rate)
      s.normalIcd = now
    }
    if (
      hit.path[1] === REACTION_MARK[1] &&
      hit.path[0] === REACTION_MARK[0] &&
      ctx.moonsign >= 2 &&
      now - s.lcrIcd > 240
    ) {
      s.radiance = Math.min(100, s.radiance + 35 * s.rate)
      s.lcrIcd = now
    }
  },
  meters(ctx, s: ZibaiState) {
    const on = inMode(ctx, s)
    return [
      {
        name: 'Phase Shift Radiance',
        value: Math.floor(on ? radianceAt(s, clock(ctx)).radiance : 0),
        max: 100,
        about:
          'In Lunar Phase Shift: +5 every 0.5 s, +5 per Phase Shift Normal Attack hit (0.5 s apart at least) and, with Ascendant Gleam, +35 per Lunar-Crystallize reaction (4 s apart; each Stride resets that); C6 gains half as much again. Spirit Steed’s Stride spends 70 (C6: all of it), and C1 starts the mode at 100.',
      },
      {
        name: 'Lunar Phase Shift',
        value: on ? 1 : 0,
        max: 1,
        ...(on && { text: 'on' }),
        about:
          'The mode her Skill starts: 15 s, longer by her own hitlag. Leaving the field ends it.',
      },
    ]
  },
  onSwapOut(ctx, s: ZibaiState) {
    s.seq = 0
    leaveMode(ctx, s)
  },
  countedBuffs(hits, c) {
    // C1: the first Stride's 2nd hit after each mode entry
    if (c < 1) return { buffs: [], extraHits: [] }
    const covered = new Set<number>()
    let armed = false
    hits.forEach((h, i) => {
      if (h.characterKey !== 'Zibai') return
      if (h.label.startsWith('Lunar Phase Shift')) armed = true
      if (h.path[1] === 'stride2Dmg' && armed) {
        covered.add(i)
        armed = false
      }
    })
    return {
      buffs: [
        {
          owner: 'Zibai',
          path: ['Zibai', 'c1FirstStride'],
          value: 'on',
          hits: covered,
        },
      ],
      extraHits: [],
    }
  },
})
