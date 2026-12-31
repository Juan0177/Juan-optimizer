import type { SimContext } from '../types'
import { defineKit } from '../types'
import {
  GCSIM,
  type NormalHit,
  normalString,
  pausedBy,
  rotationBuffsOf,
  SHORTEST_HOLD,
  templateJump,
  turretParticles,
  turretReady,
  warnHeldPress,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/chiori, main as of 2026-11-10. */

/** Normal attack string (gcsim attack.go): the cancels are its frame tables */
const chioriNormals: NormalHit[] = [
  {
    hitmarks: [17],
    hitlag: [6],
    toNormal: 19,
    toCharged: 22,
    toAbil: 17,
    frames: 22,
  },
  {
    hitmarks: [16],
    hitlag: [6],
    toNormal: 22,
    toCharged: 33,
    toAbil: 16,
    frames: 33,
  },
  {
    hitmarks: [24, 32],
    hitlag: [8, 0],
    worldTimeHits: true,
    toNormal: 41,
    toCharged: 42,
    toAbil: 32,
    frames: 42,
  },
  {
    hitmarks: [37],
    hitlag: [4],
    toNormal: 59,
    toCharged: 59,
    toAbil: 37,
    frames: 59,
  },
]

type Hit = Parameters<SimContext['hit']>[1]

/** Tamoto lasts 17.5 s and slashes every 3.6 s (each slash lands 5 frames after its tick) */
const TAMOTO_LIFE = 1050
const TAMOTO_INTERVAL = 216
/** A Kinu appears, then its attack lands 36 + 5 frames later */
const KINU_DELAY = 41
/** A1's Geo infusion (Tailoring) and Seize the Moment (Tapestry) */
const INFUSION = 300
const SEIZE = 480

interface ChioriState {
  /** Turret particle ICDs (kqmsim's particle callbacks): each one's next ready frame */
  particles: Map<string, number>
  /** Fluttering Hasode's A1 window (Tapestry or Tailoring still to come): its token while open */
  window?: number
  windowSeq: number
  /** Seize the Moment (Tapestry) lasts until this frame of her clock; its coordinated attacks so far, the last one's ICD (her clock) */
  seizeUntil: number
  seizeCount: number
  seizeIcd: number
  /** C4: the team's Kinu window lasts until this world frame (its count); its ICD and 15 s lockout run on her clock */
  c4Until: number
  c4Count: number
  c4Icd: number
  c4Lockout: number
  /** A hold Elemental Skill was the last action: a low plunge may follow */
  holdArmed: boolean
  /** Tamoto, the additional (construct) Tamoto and its construct checker: a newer one replaces
   * the older (gcsim kills the old ticker); the additional one's end */
  dollToken: number
  rockToken: number
  rockEnd: number
  checkToken: number
  /** A4: the Geo constructs created by the last check (more since is a new construct) */
  constructs: number
}

const clock = (c: SimContext) => c.characterFrame('Chiori')

/** Fluttering Hasode's Geo hits: the sweep, Tamoto, Kinu and the coordinated attack share ICD group ChioriSkill */
const skillHit = (path: string[], label: string): Hit => ({
  path,
  tag: 'skill',
  element: 'geo',
  applies: true,
  durability: 25,
  icd: 'ChioriSkill',
  label,
})

/**
 * A Tamoto spawned now: its first slash `first` frames later, then every 3.6 s while it lasts
 * (17.5 s), as long as `alive` (a newer one of its kind has not replaced it)
 */
function tamoto(
  ctx: SimContext,
  s: ChioriState,
  first: number,
  label: string,
  alive: () => boolean
) {
  const end = ctx.now + TAMOTO_LIFE
  const tick = (c: SimContext) => {
    if (!alive() || c.now >= end) return
    c.hit(5, skillHit(['skill', 'turretDmg'], label))
    // its particles: 1, or 2 at a 20% chance, 3 s ICD on Chiori's clock (kqmsim particleCB; the
    // Tamotos share it)
    c.at(5, (c2) => {
      if (turretReady(s.particles, 'tamoto', c2.characterFrame('Chiori'), 180))
        turretParticles(c2, 0, 1.2, 'Chiori')
    })
    c.at(TAMOTO_INTERVAL, tick)
  }
  ctx.at(first, tick)
}

/** The additional Tamoto (a Geo construct nearby, or C1): it replaces an older one */
function rockDoll(ctx: SimContext, s: ChioriState, label: string) {
  const token = ++s.rockToken
  s.rockEnd = ctx.now + TAMOTO_LIFE
  tamoto(ctx, s, 72, label, () => s.rockToken === token)
}

/** A4: Geo DMG +20% for 20 s (Chiori's clock) */
const a4Buff = (ctx: SimContext) =>
  ctx.buff('Chiori', ['Chiori', 'a4Construct'], 'on', 0, 1201, {
    hitlag: 'recipient',
  })

/** C4: after an A1 trigger the team's NA/CA/plunge hits (of the active character) summon Kinu for 8 s, at most once per 15 s */
function c4Activate(ctx: SimContext, s: ChioriState) {
  if (ctx.constellation('Chiori') < 4 || clock(ctx) <= s.c4Lockout) return
  s.c4Lockout = clock(ctx) + 900
  s.c4Until = ctx.now + 480
  s.c4Count = 0
  s.c4Icd = -1e9
}

/** C6: an A1 trigger (Tapestry or Tailoring) cuts Fluttering Hasode's cooldown by 12 s */
function c6Cut(ctx: SimContext) {
  if (ctx.constellation('Chiori') >= 6)
    ctx.reduceCooldown('skill', 720, 'Chiori')
}

/** A1 Tailoring: the Geo infusion for 5 s (and C4's window, C6's cut) */
function tailoring(ctx: SimContext, s: ChioriState) {
  // (gcsim's weapon infusion: 5 s on Chiori's clock)
  ctx.infuse('geo', 0, INFUSION, 'Chiori', 'self')
  ctx.buff('Chiori', ['Chiori', 'a1Infusion'], 'on', 0, INFUSION, {
    hitlag: 'recipient',
  })
  c4Activate(ctx, s)
  c6Cut(ctx)
}

/** An action that starts the A1 Tailoring (a normal attack or plunge in the window) */
function tryTailoring(ctx: SimContext, s: ChioriState) {
  if (s.window === undefined) return
  s.window = undefined
  tailoring(ctx, s)
}

export const kit = defineKit({
  characterKey: 'Chiori',
  element: 'geo',
  source: `${GCSIM}/chiori`,
  skillLetGo: () => SHORTEST_HOLD,
  simOnlyBuffs: rotationBuffsOf('Chiori', { a4Construct: 0 }),
  init: (): ChioriState => ({
    particles: new Map(),
    windowSeq: 0,
    seizeUntil: -1,
    seizeCount: 0,
    seizeIcd: -1e9,
    c4Until: -1,
    c4Count: 0,
    c4Icd: -1e9,
    c4Lockout: -1,
    holdArmed: false,
    dollToken: 0,
    rockToken: 0,
    rockEnd: -1,
    checkToken: 0,
    constructs: 0,
  }),
  onStart(ctx, s: ChioriState) {
    // A4: a Geo construct created (kqmsim's OnConstructSpawned: replacements and Lunar-
    // Crystallize's Moondrifts too), checked every 10 frames
    let moondrifts = 0
    const poll = (c: SimContext) => {
      if (c.constructsSpawned > s.constructs || c.moondrifts > moondrifts)
        a4Buff(c)
      s.constructs = c.constructsSpawned
      moondrifts = c.moondrifts
      c.at(10, poll)
    }
    ctx.at(0, poll)
  },
  // A press in the A1 window after Fluttering Hasode is Tapestry (a swap, frames of its own)
  variant(_ctx, s: ChioriState, action) {
    return action.kind === 'skill' && s.window !== undefined
      ? { key: 'tapestry', label: 'Tapestry' }
      : undefined
  },
  act(ctx, s: ChioriState, action, previous) {
    const armed = s.holdArmed
    s.holdArmed = false
    const c = ctx.constellation('Chiori')
    switch (action.kind) {
      case 'normal': {
        tryTailoring(ctx, s)
        const r = normalString(
          chioriNormals,
          action.count ?? 1,
          (i, d, j) =>
            ctx.hit(d, {
              path: ['normal', `${i}`],
              tag: 'normal',
              element: 'physical',
              applies: true,
              icd: 'normal',
              label: `N${i + 1}${j ? ' (2nd hit)' : ''}`,
            }),
          ctx
        )
        for (const { offset } of r.normalStarts!.slice(1))
          ctx.at(offset, (c2) => tryTailoring(c2, s))
        // (C6's +235% DEF on normal attacks is a premod in the sheet, not a hit)
        return r
      }
      case 'charged': {
        const hits = [25, 26]
        hits.forEach((d, j) =>
          ctx.hit(d, {
            path: ['charged', 'dmg'],
            tag: 'charged',
            element: 'physical',
            applies: true,
            icd: 'normal',
            label: j ? 'Charged Attack (2nd hit)' : 'Charged Attack',
          })
        )
        return pausedBy(
          ctx,
          {
            frames: 44,
            framesInto: {
              normal: 39,
              skill: 39,
              burst: 39,
              dash: 26,
              jump: 26,
              swap: 26,
            },
          },
          { hitmarks: [26], hitlag: [8] }
        )
      }
      case 'plunge': {
        // gcsim has only the low plunge, and only right after a hold Elemental Skill
        if (!armed) {
          ctx.note(
            'Chiori: a plunge is only modelled as the low plunge after a hold Elemental Skill (gcsim); not modelled here'
          )
          return { frames: 30 }
        }
        tryTailoring(ctx, s)
        ctx.hit(41, {
          path: ['plunging', 'low'],
          tag: 'plunge',
          element: 'physical',
          applies: true,
          icd: 'none',
          label: 'Low Plunge',
        })
        return {
          frames: 69,
          framesInto: { normal: 54, skill: 53, burst: 54, dash: 44, swap: 56 },
        }
      }
      case 'skill': {
        if (s.window !== undefined) {
          warnHeldPress(ctx, 'Chiori', action, 'Tapestry: Seize the Moment')
          // The second press in the window is Tapestry: Seize the Moment (8 s). Its forced swap is the rotation's
          s.window = undefined
          s.seizeUntil = clock(ctx) + SEIZE
          s.seizeCount = 0
          s.seizeIcd = -1e9
          c4Activate(ctx, s)
          c6Cut(ctx)
          // (gcsim's default swap delay: 1 frame)
          return {
            frames: 1,
            forcedSwap:
              ctx.members[
                (ctx.members.indexOf('Chiori') + 1) % ctx.members.length
              ],
          }
        }
        const hold = !!action.hold
        const spawn = hold ? 34 : 19
        const a1 = hold
          ? { start: 42, duration: 77 }
          : { start: 26, duration: 78 }
        s.holdArmed = hold
        ctx.hit(
          hold ? 37 : 21,
          skillHit(['skill', 'sweepDmg'], 'Fluttering Hasode (upward sweep)')
        )
        // Tamoto (a recast replaces it); with C1 and another Geo member, the additional Tamoto
        // and A4 at once; otherwise a check every 0.5 s while it lasts for a Geo construct (any
        // construct, and no additional Tamoto alive) that summons the additional one
        ctx.at(spawn, (c2) => {
          const token = ++s.dollToken
          tamoto(c2, s, 36, 'Tamoto', () => s.dollToken === token)
          const check = ++s.checkToken
          if (c >= 1 && c2.partyCount('geo') >= 2) {
            rockDoll(c2, s, 'Tamoto (C1)')
            a4Buff(c2)
            return
          }
          const end = c2.now + TAMOTO_LIFE
          const look = (c3: SimContext) => {
            if (s.checkToken !== check || c3.now >= end) return
            if (c3.now >= s.rockEnd && c3.constructs > 0) {
              rockDoll(c3, s, 'Tamoto (construct)')
              return
            }
            c3.at(30, look)
          }
          look(c2)
        })
        // A1's window: a normal attack or plunge makes Tailoring, a second press makes Tapestry; if neither, Tailoring at its end
        s.windowSeq++
        const token = s.windowSeq
        s.window = token
        ctx.at(a1.start + a1.duration - 1, (c2) => {
          if (s.window !== token) return
          s.window = undefined
          // the default Tailoring only "when on the field" (gcsim triggers it off the field too)
          if (c2.onField === 'Chiori') tailoring(c2, s)
        })
        const cooldown = { key: 'skill', frames: 960, delay: spawn }
        return hold
          ? {
              cooldown,
              frames: 88,
              framesInto: { skill: 44, plunge: 52, swap: 87, walk: 86 },
            }
          : {
              cooldown,
              frames: 51,
              framesInto: {
                normal: 42,
                skill: 30,
                burst: 43,
                dash: 42,
                jump: 42,
                swap: 49,
              },
            }
      }
      case 'burst': {
        ctx.hit(92, {
          path: ['burst', 'bloomDmg'],
          tag: 'burst',
          element: 'geo',
          applies: true,
          durability: 50,
          icd: 'none',
          label: 'Hiyoku: Twin Blades',
        })
        if (c >= 2) {
          // C2: a Kinu every 3 s for 10 s from frame 91 (the first at 3 s after it), on her clock
          for (const k of [180, 360, 540])
            ctx.atCharacter('Chiori', 91 + k, (c2) =>
              c2.hit(KINU_DELAY, {
                ...skillHit(['constellation2', 'dollDmg'], 'Kinu (C2)'),
                characterKey: 'Chiori',
              })
            )
        }
        return {
          cooldown: { key: 'burst', frames: 810 },
          frames: 101,
          framesInto: { skill: 100, dash: 100, swap: 99 },
        }
      }
      case 'dash':
        return { frames: 20, framesInto: { jump: 4 } }
      case 'jump':
        return templateJump('girl', 'sword', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
  // Tapestry (the second press in the window) has no cooldown
  cooldownKey: (s: ChioriState, action) =>
    action.kind === 'burst'
      ? 'burst'
      : action.kind === 'skill' && s.window === undefined
        ? 'skill'
        : undefined,
  onHit(ctx, s: ChioriState, hit) {
    if (hit.characterKey !== hit.onField) return
    if (hit.tag !== 'normal' && hit.tag !== 'charged' && hit.tag !== 'plunge')
      return
    // Seize the Moment: the active character's hits make a coordinated attack 1 frame later (2 per 8 s, 2 s ICD)
    const own = clock(ctx)
    if (own <= s.seizeUntil && own > s.seizeIcd) {
      s.seizeIcd = own + 120
      s.seizeCount++
      if (s.seizeCount >= 2) s.seizeUntil = -1
      ctx.hit(1, {
        ...skillHit(
          ['passive1', 'dollDmg'],
          'Seize the Moment (coordinated attack)'
        ),
        characterKey: 'Chiori',
      })
    }
    // C4: the same hits summon a Kinu (up to 3, 1 s ICD)
    if (hit.t <= s.c4Until && own > s.c4Icd) {
      s.c4Icd = own + 60
      s.c4Count++
      if (s.c4Count >= 3) s.c4Until = -1
      ctx.hit(KINU_DELAY, {
        ...skillHit(['constellation2', 'dollDmg'], 'Kinu (C4)'),
        characterKey: 'Chiori',
      })
    }
  },
  onSwapOut(_ctx, s: ChioriState) {
    s.holdArmed = false
  },
})
