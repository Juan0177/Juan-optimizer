import type { ActionResult, NormalStateStart, SimContext } from '../types'
import { defineKit, SPECIAL_NORMAL } from '../types'
import {
  atkSpdAdjust,
  GCSIM,
  hitParticles,
  joined,
  type NormalHit,
  normalString,
  rotationBuffsOf,
  templateJump,
  triggeredHitlag,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/clorinde, main as of 2026-11-10. */

/** The normal attack string (gcsim's attackHitmarks and attackFrames; the sword has no Aim cancel) */
const clorindeNormals: NormalHit[] = [
  {
    hitmarks: [18],
    hitlag: [6],
    toNormal: 19,
    toCharged: 24,
    toAbil: 18,
    frames: 24,
  },
  {
    hitmarks: [12],
    hitlag: [6],
    toNormal: 12,
    toCharged: 27,
    toAbil: 12,
    frames: 27,
  },
  {
    hitmarks: [23, 32],
    hitlag: [6, 6],
    worldTimeHits: true,
    toNormal: 40,
    toCharged: 42,
    toAbil: 32,
    frames: 42,
  },
  {
    hitmarks: [12, 18, 23],
    hitlag: [5, 5, 5],
    worldTimeHits: true,
    toNormal: 32,
    toCharged: 35,
    toAbil: 23,
    frames: 35,
  },
  {
    hitmarks: [21],
    hitlag: [11],
    toNormal: 60,
    toCharged: 60,
    toAbil: 21,
    frames: 60,
  },
]

/** Night Vigil's Swift Hunt shots, in their 3-shot cycle (gcsim's skillAttackHitmarks and frames) */
const vigilShots = [
  {
    hitmark: 8,
    frames: 18,
    toNormal: 18,
    toCharged: 18,
    toSkill: 11,
    toBurst: 10,
    toAbil: 8,
  },
  {
    hitmark: 8,
    frames: 17,
    toNormal: 17,
    toCharged: 17,
    toSkill: 10,
    toBurst: 10,
    toAbil: 8,
  },
  {
    hitmark: 9,
    frames: 20,
    toNormal: 20,
    toCharged: 20,
    toSkill: 11,
    toBurst: 11,
    toAbil: 9,
  },
]

/** Night Vigil: 6 frames of start-up + 7.5 s */
const VIGIL_FRAMES = 456
/** The skill's cooldown: 16 s, starting 6 frames after the press */
const SKILL_CD = 960
const SKILL_CD_DELAY = 6
/** Surging Blade's internal cooldown: 10 s (a status active on its expiry frame) */
const ARKHE_ICD = 601
/** Bond of Life (HP debt, a fraction of max HP) */
const SHOT_BOL = 0.35
/** Last Lightfall's Bond of Life gain by talent level (gcsim's burstBOL) */
const BURST_BOL = [
  0.66, 0.72, 0.78, 0.84, 0.9, 0.96, 1.02, 1.08, 1.14, 1.2, 1.26, 1.32, 1.38,
  1.44, 1.5,
]
/** Impale the Night heals this share of the Bond of Life (under 100%, and 100%+) */
const IMPALE_HEAL = { low: 1.04, full: 1.1 }
const IMPALE = 'Impale the Night'
/** Night Vigil turns other healing into Bond of Life: 80%, 100% with A4 */
const VIGIL_BOND = { base: 0.8, a4: 1 }
/** A4 stacks last 15 s */
const A4_DURATION = 900
/** C1 Nightwatch Shade: 1.2 s ICD */
const C1_ICD = 72
/** C6 crit buff: 12 s */
const C6_ICD = 720
/** C6 Glimbright Shade: 1 s ICD */
const C6_SHADE_ICD = 60

/** Her clock: what she runs on it lasts longer by her hitlag */
const clock = (c: SimContext) => c.characterFrame('Clorinde')

/** Her Bond of Life (a share of Max HP, 0 to 2) */
const bondOf = (c: SimContext) => c.bondRatio('Clorinde')

interface ClorindeState {
  /** Night Vigil's next Swift Hunt shot (0..2): Impale the Night resets it */
  shot: number
  /** Night Vigil is on (its end is checked at its end event) */
  vigilOn: boolean
  /** Night Vigil ends (frame of Clorinde's clock: her hitlag extends it, as gcsim's status) */
  vigilUntil: number
  /** Surging Blade's internal cooldown ends (her clock's frame) */
  arkheUntil: number
  /** C1 Nightwatch Shade's ICD ends (frame) */
  c1Until: number
  /** C6: Glimbright Shades left this cast, and the ICD of the last one (her clock's frame) */
  c6Stacks: number
  glimbrightUntil: number
  /** C6's crit buff can start again after this frame of her clock (the buff is on world time) */
  c6Until: number
  /** A1's stacks: each one's end on her clock */
  a1Until: number[]
  /** Her clock's frame the next Night Vigil particle can drop */
  particleReady: number
}

/**
 * A4: a Bond of Life change from 100%+ adds a stack of +10% CRIT Rate (2 max, 15 s, each counted
 * independently: a third replaces the oldest, which is the first to run out anyway)
 */
function a4Stack(ctx: SimContext, _s: ClorindeState) {
  ctx.buff('Clorinde', ['Clorinde', 'a4BondChanges'], '1', 0, A4_DURATION, {
    max: 2,
    hitlag: 'recipient',
  })
}

/** Night Vigil ends (its duration, or Clorinde leaving the field) */
function endVigil(s: ClorindeState) {
  s.vigilOn = false
  s.vigilUntil = -1
}

/**
 * Night Vigil's normal attacks: a Swift Hunt shot each. Under 100% Bond of Life the shot is the
 * piercing one (a box) and gains 0.35 Bond of Life on its hit. Each shot's hit triggers
 * Surging Blade when its cooldown is over (the blade lands 42 frames later).
 */
function swiftHunt(
  ctx: SimContext,
  s: ClorindeState,
  count: number
): ActionResult {
  const left = s.vigilUntil - ctx.characterFrame('Clorinde')
  let start = 0
  let idx = ctx.normalSequence(vigilShots.length, 0, true)
  // (what the shots see: the gains of the earlier shots of this action included)
  let bol = bondOf(ctx)
  let last = vigilShots[idx]
  const normalStarts: NormalStateStart[] = []
  for (let i = 0, next = 0; i < count; i++) {
    if (i && next > left) break
    start = next
    normalStarts.push({
      offset: start,
      index: SPECIAL_NORMAL,
      delays: [10, 5],
    })
    ctx.queueFrom(start)
    last = vigilShots[idx]
    const at = start + last.hitmark
    if (bol < 1) {
      ctx.hit(at, {
        path: ['skill', 'piercingDmg'],
        tag: 'normal',
        element: 'electro',
        applies: true,
        icd: 'normal',
        label: 'Swift Hunt (piercing)',
      })
      // (kqmsim clorinde/skill.go:82)
      ctx.at(at, (c2) => c2.addBond('Clorinde', SHOT_BOL))
      bol = Math.min(2, bol + SHOT_BOL)
    } else
      ctx.hit(at, {
        path: ['skill', 'normalDmg'],
        tag: 'normal',
        element: 'electro',
        applies: true,
        icd: 'normal',
        label: 'Swift Hunt (normal shot)',
      })
    if (clock(ctx) + at >= s.arkheUntil) {
      ctx.hit(at + 42, {
        path: ['skill', 'bladeDmg'],
        tag: 'skill',
        element: 'electro',
        applies: false,
        icd: 'none',
        label: 'Surging Blade',
      })
      // its defense halt pauses Clorinde (on the field), whatever she is doing then
      triggeredHitlag(ctx, 'Clorinde', at + 42, 4, 'Surging Blade hitlag')
      s.arkheUntil = clock(ctx) + at + ARKHE_ICD
    }
    idx = (idx + 1) % vigilShots.length
    next += atkSpdAdjust(last.toNormal, ctx.normalAttackSpeed(i > 0))
  }
  const shots = normalStarts.length
  ctx.normalSequence(vigilShots.length, shots, true)
  const speed = ctx.normalAttackSpeed(shots > 1)
  const cancel = (frames: number) => start + atkSpdAdjust(frames, speed)
  return {
    normalStarts,
    frames: cancel(last.frames),
    framesInto: {
      normal: cancel(last.toNormal),
      charged: cancel(last.toCharged),
      skill: cancel(last.toSkill),
      burst: cancel(last.toBurst),
      dash: cancel(last.toAbil),
      jump: cancel(last.toAbil),
      swap: cancel(last.toAbil),
    },
  }
}

/** C6: the Glimbright Shade (1 s ICD) while Night Vigil lasts, 37 frames into Impale at 100%+ */
function glimbrightShade(ctx: SimContext, s: ClorindeState) {
  if (!s.vigilOn || clock(ctx) <= s.glimbrightUntil) return
  s.c6Stacks--
  s.glimbrightUntil = clock(ctx) + C6_SHADE_ICD
  ctx.hit(0, {
    characterKey: 'Clorinde',
    path: ['constellation6', 'dmg'],
    tag: 'normal',
    element: 'electro',
    applies: true,
    icd: 'ClorindeElementalArt',
    label: 'Glimbright Shade (C6)',
  })
}

/**
 * The skill's first press: Night Vigil (its shots, and Impale the Night on the next press),
 * the skill's cooldown, and C6's crit buff
 */
function vigil(ctx: SimContext, s: ClorindeState, c: number): ActionResult {
  s.vigilOn = true
  s.vigilUntil = ctx.characterFrame('Clorinde') + VIGIL_FRAMES
  // (on through its last frame)
  ctx.atCharacter('Clorinde', VIGIL_FRAMES + 1, (c2) => {
    if (s.vigilOn && c2.characterFrame('Clorinde') > s.vigilUntil) endVigil(s)
  })
  if (c >= 6) {
    s.c6Stacks = 6
    if (clock(ctx) > s.c6Until) {
      s.c6Until = clock(ctx) + C6_ICD
      ctx.buff('Clorinde', ['Clorinde', 'c6AfterSkill'], 'on', 0, C6_ICD)
    }
  }
  return {
    cooldown: { key: 'skill', frames: SKILL_CD, delay: SKILL_CD_DELAY },
    frames: 33,
    framesInto: { normal: 31, skill: 32, dash: 6, jump: 25, swap: 25 },
  }
}

/**
 * Impale the Night (the skill's press in Night Vigil): by Bond of Life, 3 hits and a heal of
 * it (100%+), 1 hit and the heal (under 100%), or 1 hit with no heal (0). It resets the
 * Night Vigil shot cycle. No cooldown.
 */
function impale(ctx: SimContext, s: ClorindeState, c: number): ActionResult {
  const bol = bondOf(ctx)
  const strike = (path: string[], label: string) =>
    ctx.hit(11, {
      path,
      tag: 'normal',
      element: 'electro',
      applies: true,
      icd: 'normal',
      label,
    })
  if (bol >= 1) {
    for (let k = 0; k < 3; k++)
      strike(
        ['skill', 'thrust3Dmg'],
        `Impale the Night (100%+ BoL, hit ${k + 1})`
      )
    // C6: the Glimbright Shade 37 frames in
    if (c >= 6 && s.c6Stacks > 0) ctx.at(37, (c2) => glimbrightShade(c2, s))
  } else if (bol >= 1e-7)
    strike(['skill', 'thrust2Dmg'], 'Impale the Night (<100% BoL)')
  else strike(['skill', 'thrust1Dmg'], 'Impale the Night (0% BoL)')
  if (bol >= 1e-7)
    // the heal (6 frames in): the Bond of Life times its multiplier, with her healing bonuses, pays
    // all of the Bond first (kqmsim skill.go:181; without tracked HP the Bond is cleared all the same)
    ctx.at(6, (c2) => {
      const max = c2.calculate('Clorinde', ['total', 'hp']) ?? 0
      const bonus =
        1 +
        (c2.calculate('Clorinde', ['total', 'heal_']) ?? 0) +
        (c2.calculate('Clorinde', ['total', 'incHeal_']) ?? 0)
      const mult = bol >= 1 ? IMPALE_HEAL.full : IMPALE_HEAL.low
      const label = `${IMPALE} (${bol >= 1 ? '100%+' : '<100%'} BoL)`
      c2.healAmount(
        'Clorinde',
        'Clorinde',
        bondOf(c2) * max * mult * bonus,
        label
      )
      if (!c2.healthTracked) c2.clearBond('Clorinde')
    })
  return {
    frames: 43,
    framesInto: {
      normal: 24,
      skill: 24,
      burst: 24,
      dash: 25,
      jump: 25,
      swap: 42,
    },
  }
}

/** Normal attacks outside Night Vigil (gcsim's attack frames) */
const clorindeNormal = (ctx: SimContext, count: number): ActionResult =>
  normalString(
    clorindeNormals,
    count,
    (i, d) =>
      ctx.hit(d, {
        path: ['normal', `${i}`],
        tag: 'normal',
        element: 'physical',
        applies: true,
        icd: 'normal',
        label: `N${i + 1}`,
      }),
    ctx
  )

export const kit = defineKit({
  characterKey: 'Clorinde',
  element: 'electro',
  // (gcsim's status: Night Vigil's frames left on her clock)
  gcsimFields: {
    normal: (ctx, s: ClorindeState) =>
      s.vigilOn
        ? ctx.normalSequence(vigilShots.length, 0, true) + 1
        : undefined,
    'status.clorinde-night-watch': (ctx, s: ClorindeState) =>
      s.vigilOn
        ? Math.max(0, s.vigilUntil - ctx.characterFrame('Clorinde'))
        : 0,
  },
  source: `${GCSIM}/clorinde`,
  simOnlyBuffs: rotationBuffsOf('Clorinde', { a1Reactions: 0 }),
  init: (): ClorindeState => ({
    shot: 0,
    vigilOn: false,
    vigilUntil: -1,
    arkheUntil: -1,
    c1Until: -1,
    c6Stacks: 0,
    glimbrightUntil: -1,
    c6Until: -1,
    a1Until: [],
    particleReady: -1e9,
  }),
  // In Night Vigil her normal attacks are Swift Hunt and her E is Impale the Night, and her Q has
  // cancels of its own (gcsim's burstSkillStateFrames)
  variant(_ctx, s: ClorindeState, action) {
    if (!s.vigilOn) return undefined
    const mode = 'Night Vigil'
    switch (action.kind) {
      case 'normal':
        return { key: 'nightVigil', label: 'Swift Hunt', mode }
      case 'skill':
        return { key: 'nightVigil', label: 'Impale the Night', mode }
      case 'burst':
        return { key: 'nightVigil', label: 'Last Lightfall', mode }
      default:
        return undefined
    }
  },
  act(ctx, s: ClorindeState, action, previous) {
    const c = ctx.constellation('Clorinde')
    switch (action.kind) {
      case 'normal': {
        const count = action.count ?? 1
        if (!s.vigilOn) return clorindeNormal(ctx, count)
        const shots = swiftHunt(ctx, s, count)
        return joined(
          ctx,
          shots,
          count - shots.normalStarts!.length,
          clorindeNormal
        )
      }
      case 'charged':
        // (Night Vigil: she cannot use Charged Attacks)
        if (s.vigilOn)
          return {
            frames: 0,
            failed: 'Clorinde cannot use Charged Attacks in Night Vigil',
          }
        ctx.hit(38, {
          path: ['charged', 'dmg'],
          tag: 'charged',
          element: 'physical',
          applies: true,
          icd: 'normal',
          label: 'Charged Attack',
        })
        return {
          frames: 68,
          framesInto: { normal: 66, dash: 38, jump: 38, swap: 45 },
        }
      case 'skill':
        return s.vigilOn ? impale(ctx, s, c) : vigil(ctx, s, c)
      case 'burst': {
        for (const delay of [97, 103, 109, 115, 121])
          ctx.hit(delay, {
            path: ['burst', 'skillDmg'],
            tag: 'burst',
            element: 'electro',
            applies: true,
            icd: 'burst',
            label: 'Last Lightfall',
          })
        // the Bond of Life gain by the burst's level (the sheet's, or 10, +3 from C5, without it)
        const level = Math.min(
          14,
          Math.max(
            0,
            Math.round(
              ctx.calculate('Clorinde', ['total', 'burstIndex']) ??
                9 + (c >= 5 ? 3 : 0)
            )
          )
        )
        // the gain (13 frames in, a character task); C4's Last Lightfall DMG bonus from the Bond of
        // Life then
        ctx.atCharacter('Clorinde', 13, (c2) => {
          // (kqmsim burst.go:56)
          c2.addBond('Clorinde', BURST_BOL[level])
          // C4: +2% Last Lightfall DMG per 1% Bond of Life, max 200% (the sheet's 5% steps)
          const pct = Math.min(100, Math.floor((bondOf(c2) * 100) / 5) * 5)
          if (c >= 4 && pct >= 10)
            c2.buff('Clorinde', ['Clorinde', 'c4BondPercent'], `${pct}`, 0, 120)
        })
        return {
          cooldown: { key: 'burst', frames: 900 },
          frames: 128,
          framesInto: s.vigilOn
            ? { normal: 127, skill: 127, dash: 127, swap: 127 }
            : { dash: 127, swap: 127 },
        }
      }
      case 'dash':
        // the template's dash (Lady body)
        return { frames: 22, framesInto: { jump: 3 } }
      case 'jump':
        // the template's jump (Lady body): longer right after a dash
        return templateJump('lady', 'sword', previous, ctx)
      default:
        // gcsim has no plunge for Clorinde (her plunge data is in config.yml only): no damage
        return { frames: 30 }
    }
  },
  onHit(ctx, s: ClorindeState, hit) {
    // game files' drop: a Swift Hunt shot, Impale the Night or C1's Nightvigil Shade hit drops 1
    // particle, then 2 s of cooldown on her clock (gcsim's particleCB)
    if (
      hit.characterKey === 'Clorinde' &&
      ((hit.path[0] === 'skill' && hit.path[1] !== 'bladeDmg') ||
        hit.path[0] === 'constellation1')
    )
      s.particleReady = hitParticles(ctx, 'Clorinde', s.particleReady, 120, 1)
    if (
      hit.path[0] === '_reaction' &&
      ([
        'electroCharged',
        'lunarCharged',
        'superconduct',
        'stellarConduct',
        'aggravate',
        'quicken',
        'hyperbloom',
        'overloaded',
        'electroSwirl',
      ].includes(hit.path[1]) ||
        // (Electro Crystallize: the crystallize marker carries the aura it consumed)
        (hit.path[1] === 'crystallize' && hit.element === 'electro'))
    ) {
      s.a1Until = s.a1Until.filter((until) => until > clock(ctx))
      if (s.a1Until.length === 3) s.a1Until.shift()
      s.a1Until.push(clock(ctx) + 900)
      ctx.state('Clorinde', ['Clorinde', 'a1Reactions'], `${s.a1Until.length}`)
      ctx.atCharacter('Clorinde', 900, (c) => {
        s.a1Until = s.a1Until.filter((until) => until > clock(c))
        c.state(
          'Clorinde',
          ['Clorinde', 'a1Reactions'],
          s.a1Until.length ? `${s.a1Until.length}` : ''
        )
      })
    }
    // C1 Nightwatch Shade: an Electro Normal Attack hit of Clorinde's in Night Vigil (1.2 s
    // ICD): 2 coordinated hits, 1 frame later
    if (
      ctx.constellation('Clorinde') < 1 ||
      hit.characterKey !== 'Clorinde' ||
      hit.tag !== 'normal' ||
      hit.element !== 'electro' ||
      !s.vigilOn ||
      hit.t < s.c1Until
    )
      return
    s.c1Until = hit.t + C1_ICD
    for (let k = 0; k < 2; k++)
      ctx.hit(1, {
        characterKey: 'Clorinde',
        path: ['constellation1', 'dmg'],
        tag: 'normal',
        element: 'electro',
        applies: true,
        icd: 'ClorindeElementalArt',
        label: 'Nightwatch Shade (C1)',
      })
  },
  // she leaves Night Vigil when she leaves the field (the game text; gcsim keeps it)
  onSwapOut(_ctx, s: ClorindeState) {
    if (s.vigilOn) endVigil(s)
  },
  // in Night Vigil, healing other than Impale the Night's restores no HP: it becomes Bond of Life,
  // 80% of it (100% with A4) (kqmsim clorinde/heal.go)
  onBeforeHeal(ctx, s: ClorindeState, heal) {
    if (!s.vigilOn) return undefined
    if (heal.source === 'Clorinde' && heal.label?.startsWith(IMPALE))
      return undefined
    const max = ctx.calculate('Clorinde', ['total', 'hp'])
    const a4 = (ctx.calculate('Clorinde', ['asc']) ?? 6) >= 4
    if (max)
      ctx.addBond(
        'Clorinde',
        (heal.amount * (a4 ? VIGIL_BOND.a4 : VIGIL_BOND.base)) / max
      )
    return 0
  },
  // A4: a Bond of Life change from 100%+ (kqmsim asc.go: the Bond before it)
  onBondChange(ctx, s: ClorindeState, change) {
    if (change.characterKey === 'Clorinde' && change.before >= 1 - 1e-9)
      a4Stack(ctx, s)
  },
  // Impale the Night (in Night Vigil) has no cooldown: the press waits for the skill's
  cooldownKey: (s: ClorindeState, action) =>
    action.kind === 'skill'
      ? s.vigilOn
        ? undefined
        : 'skill'
      : action.kind === 'burst'
        ? 'burst'
        : undefined,
})
