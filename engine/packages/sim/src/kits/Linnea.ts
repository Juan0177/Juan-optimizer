import { HARMONY_MARK } from '../lunarCrystallize'
import type { RotationAction } from '../parse'
import type { SimContext, SimHit } from '../types'
import { defineKit } from '../types'
import {
  KQMSIM,
  type NormalHit,
  normalString,
  templateJump,
  turretParticles,
  turretReady,
} from './common'

/* Adapted from KQM-git/kqmsim (AGPLv3), pinned by KQMSIM. */

/*
 * Constellations follow the game text where the pinned kqmsim differs: C1's Field Catalog fills
 * to 18 on her Skill at C6 (kqmsim adds 6), and C6 consumes two stacks for 150% of the original
 * bonus (the sheet's numbers; kqmsim multiplies by both, 300%); C2's Hydro/Geo CRIT DMG reaches
 * every Hydro and Geo member (kqmsim stops at the first other element).
 */

/*
 * Her frames are gcsim's count sheet's (its own kit still has placeholders): Lumi's intervals there
 * count from the attack's last hit, as her attack cooldowns in the game files (2 s, the hammer 4 s,
 * 5 s in Standard Power Form) and the eleven Pummelers of a 25 s Lumi show; gcsim counts them from
 * the first, and its Standard Power interval (2 s) contradicts the game's "longer intervals".
 */

/** Release at 15 / 12 / 47, 10 frames of travel; anything but a normal or a walk may follow it */
const normals: NormalHit[] = [
  {
    hitmarks: [25],
    toNormal: 28,
    toCharged: 15,
    toAbil: 15,
    frames: 41,
  },
  {
    hitmarks: [22],
    toNormal: 27,
    toCharged: 12,
    toAbil: 12,
    frames: 42,
  },
  {
    hitmarks: [57],
    toNormal: 85,
    toCharged: 47,
    toAbil: 47,
    frames: 85,
  },
]
/**
 * Taps after the Skill until the Million Ton Crush. The game wants a fourth (KQM writes "5[E]"):
 * "E E E E" stands for the same combo with the same timing, and a fifth E is that last tap
 */
const FEEDS = 3
/** From one tap to the next, and how long the next one may take */
const TAP = 16
const TAP_WINDOW = 34
/** Lumi: from her summon to her first attack */
const BORN = 77
/** The Pummeler's second hit */
const SECOND_POUND = 21
/** From a Pummeler's first hit to the end of its animation, when she picks her next attack */
const POUND_END = 53
/** From picking the Hammer to its hit */
const HAMMER_HIT = 56
/** From one attack's (first) hit to the next Pummeler's: after a Pummeler, a Hammer, and in
 * Standard Power Form */
const POUND_TO_POUND = 143
const HAMMER_TO_POUND = 62
const STANDARD_INTERVAL = 322
/** An attack under way when her time is up still lands */
const WINDUP = 22
interface LinneaState {
  /** Turret particle ICDs (kqmsim's particle callbacks): each one's next ready frame */
  particles: Map<string, number>
  end: number
  token: number
  recastEnd: number
  recasts: number
  /** The press that began the combo */
  cast?: RotationAction
  recastToken: number
  standard: boolean
  /** Lumi's last Hammer (4 s cooldown) */
  hammerAt: number
  /** C1's Field Catalog stacks, until (her clock, 10 s) */
  c1Stacks: number
  c1End: number
}

/** C1: gain Field Catalog stacks (max 18, 10 s); C6 fills them */
function catalog(ctx: SimContext, s: LinneaState, stacks: number) {
  if (ctx.constellation('Linnea') < 1) return
  const f = ctx.characterFrame('Linnea')
  if (f >= s.c1End) s.c1Stacks = 0
  s.c1End = f + 600
  s.c1Stacks = Math.min(
    18,
    s.c1Stacks + (ctx.constellation('Linnea') >= 6 ? 18 : stacks)
  )
}

/** Lunar-Crystallize DMG: direct hits and the reaction's (Moondrift Harmony) */
const isLunarCrystallize = (hit: SimHit) =>
  hit.tag === 'directLunarCrystallize' ||
  hit.tag === 'reactionLunarCrystallize' ||
  (hit.path[0] === 'reaction' && hit.path[1] === 'lunarcrystallize')
/** Lumi's particles from a hit now: 3, 9 s ICD on Linnea's clock (kqmsim particleCB) */
function lumiParticles(ctx: SimContext, s: LinneaState) {
  if (turretReady(s.particles, 'lumi', ctx.characterFrame('Linnea'), 540))
    turretParticles(ctx, 0, 3, 'Linnea')
}

const lumiActs = (ctx: SimContext, s: LinneaState, token: number) =>
  token === s.token && ctx.now - WINDUP < s.end

function pummeler(ctx: SimContext, s: LinneaState, token: number) {
  if (!lumiActs(ctx, s, token)) return
  for (const delay of [0, SECOND_POUND])
    ctx.at(delay, (c) => {
      if (token !== s.token) return
      c.hit(0, {
        path: ['skill', 'pummelerDmg'],
        tag: 'skill',
        element: 'geo',
        applies: true,
        icd: 'skill',
        label: `Lumi Pound-Pound Pummeler ${delay ? 2 : 1}`,
      })
      lumiParticles(c, s)
    })
  if (s.standard) ctx.at(STANDARD_INTERVAL, (c) => pummeler(c, s, token))
  else
    ctx.at(POUND_END, (c) =>
      nextAttack(c, s, token, POUND_TO_POUND - POUND_END)
    )
}
/** In Super Power Form: the Hammer if a Moondrift is near and it is ready, else the Pummeler */
function nextAttack(
  ctx: SimContext,
  s: LinneaState,
  token: number,
  pound: number
) {
  if (ctx.moondrifts <= 0 || ctx.now < s.hammerAt + 240) {
    ctx.at(pound, (c) => pummeler(c, s, token))
    return
  }
  ctx.at(HAMMER_HIT, (c) => {
    if (!lumiActs(c, s, token)) return
    s.hammerAt = c.now
    if (c.constellation('Linnea') >= 2 && c.moonsign >= 2) c.triggerHarmony()
    c.hit(0, {
      path: ['skill', 'hammerDmg'],
      tag: 'directLunarCrystallize',
      element: 'geo',
      label: 'Lumi Heavy Overdrive Hammer (Lunar-Crystallize)',
    })
    lumiParticles(c, s)
    c.at(HAMMER_TO_POUND, (d) => pummeler(d, s, token))
  })
}
/** Summons Lumi, whose first attack comes `first` frames later */
function summon(
  ctx: SimContext,
  s: LinneaState,
  standard: boolean,
  first: number
) {
  const token = ++s.token
  s.standard = standard
  s.end = ctx.now + 1500
  s.hammerAt = Number.NEGATIVE_INFINITY
  const shred = (c: SimContext) => {
    if (token !== s.token || c.now >= s.end) return
    c.buff('Linnea', ['Linnea', 'a1Lumi'], 'on', 0, 90, { hitlag: 'enemy' })
    c.at(60, shred)
  }
  shred(ctx)
  if (standard) ctx.at(first, (c) => pummeler(c, s, token))
  else ctx.at(first - HAMMER_HIT, (c) => nextAttack(c, s, token, HAMMER_HIT))
}
/** Without another tap within `frames`, Lumi appears in Super Power Form */
function waitForTap(ctx: SimContext, s: LinneaState, frames: number) {
  const token = ++s.recastToken
  s.recastEnd = ctx.now + frames
  ctx.at(frames, (c) => {
    if (token === s.recastToken) summon(c, s, false, BORN)
  })
}
/** What the Skill cancels into; a tap (`skill`) as soon as its button lights up */
const skillInto = {
  normal: 33,
  skill: 13,
  burst: 15,
  dash: 14,
  jump: 14,
  swap: 13,
  walk: 32,
}
/** Whether an E is a tap for Lumi. After the crush's, only a fifth written with it: a rotation that
 * loops right back to the press that began the combo casts anew */
const isTap = (s: LinneaState, action: RotationAction, now: number) =>
  action.kind === 'skill' &&
  now < s.recastEnd &&
  (s.recasts < FEEDS || action !== s.cast)
/** The crush's cancels, `before` frames ahead of the last tap (its swap isn't counted: with the first
 * ungreyed frame, like the Skill's own) */
const crushFrames = (before: number) => ({
  frames: before + 63,
  framesInto: {
    normal: before + 61,
    skill: before || 63,
    dash: before + 9,
    jump: before + 9,
    swap: before + 8,
    walk: before + 107,
  },
})

export const kit = defineKit({
  characterKey: 'Linnea',
  moonsign: 1,
  element: 'geo',
  source: `${KQMSIM}/linnea`,
  simOnlyBuffs: () => [
    ['Linnea', 'a1Lumi'],
    ['Linnea', 'c1TeamStacks'],
    ['Linnea', 'c1LumiStacks'],
    ['Linnea', 'c2Moondrift'],
    ['Linnea', 'c4Moondrift'],
  ],
  init: (): LinneaState => ({
    particles: new Map(),
    end: -1,
    token: 0,
    recastEnd: -1,
    recasts: 0,
    recastToken: 0,
    standard: false,
    hammerAt: Number.NEGATIVE_INFINITY,
    c1Stacks: 0,
    c1End: -1,
  }),
  cooldownKey: (s: LinneaState, action, now) =>
    isTap(s, action, now)
      ? undefined
      : action.kind === 'skill'
        ? 'skill'
        : action.kind === 'burst'
          ? 'burst'
          : undefined,
  onHit(ctx, s: LinneaState, hit) {
    const c = ctx.constellation('Linnea')
    if (hit.path[0] === HARMONY_MARK[0] && hit.path[1] === HARMONY_MARK[1]) {
      // C1: 6 Field Catalog stacks; C2: Hydro/Geo CRIT DMG for 8 s; C4: DEF for 5 s (the active
      // member's, and her own), each on its holder's hitlag clock
      catalog(ctx, s, 6)
      if (c >= 2)
        ctx.buff('Linnea', ['Linnea', 'c2Moondrift'], 'on', 0, 480, {
          hitlag: 'recipient',
        })
      if (c >= 4)
        ctx.buff('Linnea', ['Linnea', 'c4Moondrift'], 'on', 0, 300, {
          hitlag: 'recipient',
        })
      return
    }
    // C1: each Lunar-Crystallize DMG instance consumes a stack (2 at C6) for a DEF-based bonus;
    // Million Ton Crush consumes up to 5 (10) for its own larger one
    if (c < 1 || !isLunarCrystallize(hit)) return
    if (ctx.characterFrame('Linnea') >= s.c1End) s.c1Stacks = 0
    if (s.c1Stacks <= 0) return
    const crush = hit.characterKey === 'Linnea' && hit.path[1] === 'crushDmg'
    const used = Math.min(s.c1Stacks, (crush ? 5 : 1) * (c >= 6 ? 2 : 1))
    s.c1Stacks -= used
    hit.states = [
      ...(hit.states ?? []),
      crush
        ? {
            owner: 'Linnea',
            path: ['Linnea', 'c1LumiStacks'],
            value: `${used}`,
          }
        : { owner: 'Linnea', path: ['Linnea', 'c1TeamStacks'], value: 'on' },
    ]
  },
  // E tapped again within the window after it feeds Lumi (Continuous Tapping), the last tap for the
  // Million Ton Crush: their own frames
  variant(ctx, s: LinneaState, action) {
    if (!isTap(s, action, ctx.now)) return
    if (s.recasts >= FEEDS)
      return { key: 'fifthTap', label: 'Continuous Tapping (fifth tap)' }
    return s.recasts === FEEDS - 1
      ? { key: 'crush', label: 'Continuous Tapping (Million Ton Crush)' }
      : { key: 'feed', label: 'Continuous Tapping (feed Lumi)' }
  },
  act(ctx, s: LinneaState, action, previous) {
    switch (action.kind) {
      case 'normal':
        return normalString(
          normals,
          action.count ?? 1,
          (i, d) =>
            ctx.hit(d, {
              path: ['normal', `${i}`],
              tag: 'normal',
              element: 'physical',
              applies: true,
              icd: 'none',
              label: `N${i + 1}`,
            }),
          ctx
        )
      case 'charged':
        ctx.hit(96, {
          path: ['charged', 'fullyAimed'],
          tag: 'charged',
          element: 'geo',
          applies: true,
          icd: 'none',
          label: 'Fully-Charged Aimed Shot',
        })
        return { frames: 94, framesInto: { dash: 86, jump: 86 } }
      case 'skill':
        if (isTap(s, action, ctx.now)) {
          s.recasts++
          if (s.recasts < FEEDS) {
            waitForTap(ctx, s, TAP_WINDOW)
            return { frames: 44, framesInto: { ...skillInto, skill: TAP } }
          }
          if (s.recasts > FEEDS) {
            s.recastEnd = ctx.now
            return crushFrames(0)
          }
          ++s.recastToken
          s.recastEnd = ctx.now + TAP_WINDOW
          ctx.at(TAP + 4, (c) => summon(c, s, true, 177))
          ctx.at(TAP + 46, (c) => {
            if (c.constellation('Linnea') >= 2 && c.moonsign >= 2)
              c.triggerHarmony()
            c.hit(0, {
              path: ['skill', 'crushDmg'],
              tag: 'directLunarCrystallize',
              element: 'geo',
              label: 'Lumi Million Ton Crush (Lunar-Crystallize)',
            })
            lumiParticles(c, s)
          })
          return crushFrames(TAP)
        }
        s.recasts = 0
        s.cast = action
        s.end = ctx.now
        ++s.token
        waitForTap(ctx, s, 33)
        // C1: the cast (not a recast) gives Field Catalog stacks
        catalog(ctx, s, 6)
        return {
          frames: 44,
          framesInto: skillInto,
          cooldown: { key: 'skill', frames: 1080, delay: 1 },
        }
      case 'burst':
        // a new Lumi takes the place of the one on the field, in the same form
        ctx.at(137, (c) => summon(c, s, s.standard && c.now < s.end, BORN))
        ctx.hit(96, {
          path: ['_heal', 'burst', 'initialHeal'],
          tag: 'other',
          element: 'physical',
          weight: ctx.members.length,
          label: 'Survival Guide (Initial Heal)',
        })
        for (let i = 1; i <= 12; i++)
          ctx.hit(96 + i * 59, {
            path: ['_heal', 'burst', 'continuousHeal'],
            tag: 'other',
            element: 'physical',
            label: 'Survival Guide (Heal)',
          })
        return {
          frames: 151,
          framesInto: {
            normal: 147,
            skill: 95,
            dash: 98,
            jump: 99,
            swap: 97,
            walk: 119,
          },
          cooldown: { key: 'burst', frames: 900 },
        }
      case 'dash':
        // gcsim's template dash for her body: 20 frames, 4 into a jump
        return { frames: 20, framesInto: { jump: 4 } }
      case 'jump':
        return templateJump('girl', 'bow', previous, ctx)
      default:
        return {
          frames: 30,
          failed: `Linnea: ${action.kind} is not supported by the pinned native kit.`,
        }
    }
  },
})
