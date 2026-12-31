import type {
  ActionResult,
  HitElement,
  NormalStateStart,
  SimContext,
} from '../types'
import { defineKit, SPECIAL_NORMAL } from '../types'
import {
  AIMED_CHARGE,
  atkSpdAdjust,
  flatEnergy,
  GCSIM,
  joined,
  type NormalHit,
  normalString,
  rotationBuffsOf,
  templateJump,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/chasca, main as of 2026-11-10. */

/** A normal attack's arrow travels 10 frames (gcsim's default `travel`) before it hits */
const TRAVEL = 10

/**
 * The physical normal string outside the blessing: gcsim's attackHitmarks plus the arrow's travel
 * (the cancels are from the release). gcsim's Attack() loops `for hitmark := range` over the
 * hitmarks, which yields their indices (0, 1), so its arrows land at windup + index + travel; we
 * use the hitmarks it intends.
 */
const chascaNormals: NormalHit[] = [
  {
    hitmarks: [10 + TRAVEL],
    toNormal: 17,
    toCharged: 10,
    toAbil: 10,
    frames: 27,
  },
  { hitmarks: [8 + TRAVEL], toNormal: 19, toCharged: 8, toAbil: 8, frames: 29 },
  {
    hitmarks: [14 + TRAVEL, 20 + TRAVEL],
    toNormal: 36,
    toCharged: 20,
    toAbil: 20,
    frames: 53,
  },
  {
    hitmarks: [39 + TRAVEL],
    toNormal: 73,
    toCharged: 39,
    toAbil: 39,
    frames: 62,
  },
]

/** Nightsoul Blessing: 80 points, drained at 8 a second (10 s); a dash costs 13.3 */
const BLESSING = 600
const DASH_COST = (13.3 / 8) * 60
/** The Elemental Skill's cooldown (6.5 s) starts when the blessing ends */
const SKILL_CD = 390
/** A Burst holds her in the air for 102 frames, however early the blessing ends */
const BURST_FALL = 102
/** A plunge is available for 26 frames after the blessing ends (or after a Burst, 102 frames in) */
const PLUNGE_WINDOW = 26
/** The blessing over, she falls: what can follow, in frames from its end (gcsim's skillCancelFrames) */
const FALL: Partial<Record<Cancel, number>> = {
  normal: 38,
  charged: 38,
  plunge: 2,
  burst: 39,
  swap: 37,
}
const FALL_END = 40
/** ICD groups (gcsim's overrides): Shadowhunt and Tap share one; Shining and the Burst's shells have their own */
const GROUP_EXTRA = 'Chasca_MultiAimAttack_Extra'
const GROUP_BASE = 'Chasca_MultiAimAttack_Base'
const GROUP_BURST = 'Chasca_MultiAimAttack_ElementalBurst'

const PHEC = ['pyro', 'hydro', 'cryo', 'electro'] as const
type Phec = (typeof PHEC)[number]

type Cancel = keyof NonNullable<ActionResult['framesInto']>

interface ChascaState {
  /** The blessing ends at this frame (undefined: not in it) */
  blessingEnd: number | undefined
  /** Bumped on each change to the blessing, so an old end does nothing */
  gen: number
  /** A plunge is available from `plungeFrom` until `plungeUntil` */
  plungeFrom: number
  plungeUntil: number
  /** When the last blessing ended, and when her last action started */
  endedAt: number
  lastStart: number
  /** C6 Fatal Rounds: on until this frame, and its ICD */
  fatalUntil: number
  fatalIcdUntil: number
  /** A4 Nightsoul Burst: its team ICD */
  nsBurstIcdUntil: number
}

const endBlessing = (c: SimContext, s: ChascaState) => {
  s.blessingEnd = undefined
  s.endedAt = c.now
  s.plungeFrom = c.now
  s.plungeUntil = c.now + PLUNGE_WINDOW
}

/** The party's Pyro / Hydro / Cryo / Electro members, one entry each */
const phecPool = (ctx: SimContext): Phec[] => {
  const pool: Phec[] = []
  for (const e of PHEC) for (let i = 0; i < ctx.partyCount(e); i++) pool.push(e)
  return pool
}

/** gcsim's Intn: a uniform index below n */
const pick = <T>(ctx: SimContext, list: readonly T[]): T =>
  list[Math.min(list.length - 1, Math.floor(ctx.random() * list.length))]

/**
 * The six Shadowhunt bullets, in the order they are loaded (gcsim's draws). Anemo, except: bullet 3
 * converts to a random unique party element with the A1 chance (by unique elements, +0.333 at C1),
 * and C1 then converts bullet 2 too; bullets 4-6 are drawn at random from the party's PHEC members
 * without repeats (the pool refills when it runs out), each only with 3 / 2 / 1 or more of them.
 */
const shadowhuntBullets = (ctx: SimContext, c: number): HitElement[] => {
  const party = phecPool(ctx)
  const unique = PHEC.filter((e) => ctx.partyCount(e) > 0)
  const b: HitElement[] = ['anemo', 'anemo', 'anemo', 'anemo', 'anemo', 'anemo']
  if (unique.length) {
    const chance =
      [0, 0.333, 0.667, 1][Math.min(unique.length, 3)] + (c >= 1 ? 0.333 : 0)
    if (!(ctx.random() > chance)) b[2] = pick(ctx, unique)
    if (c >= 1 && b[2] !== 'anemo') b[1] = pick(ctx, unique)
  }
  let pool = [...party]
  for (let k = 0; k < 3; k++) {
    if (party.length < 3 - k) continue
    if (!pool.length) pool = [...party]
    const i = Math.min(pool.length - 1, Math.floor(ctx.random() * pool.length))
    b[3 + k] = pool[i]
    pool[i] = pool[pool.length - 1]
    pool.pop()
  }
  return b
}

/**
 * An action started with `left` frames of the blessing to go. What could follow it only once the blessing
 * is over waits for her fall, which starts `from` frames in at the earliest, takes `delay` longer and is
 * over by `max`. There is no swap before the blessing is over. (gcsim's skillNextFrames; there she can also
 * act, still in the air, as soon as the animation of a tap, a dash or a Burst would have ended)
 */
function orFall(
  result: ActionResult,
  left: number,
  { from = 0, delay = 0, max = Number.POSITIVE_INFINITY } = {}
): ActionResult {
  const fall = (kind?: Cancel) =>
    Math.min(
      max,
      Math.max(left, from) + delay + ((kind && FALL[kind]) ?? FALL_END)
    )
  const own = (kind: Cancel) => result.framesInto?.[kind] ?? result.frames
  const into = (kind: Cancel) => (own(kind) < left ? own(kind) : fall(kind))
  return {
    ...result,
    frames: result.frames < left ? result.frames : fall(),
    framesInto: {
      normal: into('normal'),
      charged: into('charged'),
      skill: into('skill'),
      burst: into('burst'),
      dash: into('dash'),
      jump: into('jump'),
      plunge: into('plunge'),
      swap: own('swap') < left ? left + FALL.swap! : fall('swap'),
    },
  }
}

/** The physical normal string outside the blessing, its first attack after `windup` frames */
const groundString = (ctx: SimContext, count: number, windup: number) =>
  normalString(
    chascaNormals,
    count,
    (i, d, j) =>
      ctx.hit(d, {
        path: ['normal', `${i}`],
        tag: 'normal',
        element: 'physical',
        applies: true,
        label: `N${i + 1}${j ? ` (hit ${j + 1})` : ''}`,
      }),
    ctx,
    (hit, _, step) => (step ? hit : { ...hit, windup })
  )

/**
 * A Normal Attack in the blessing: one Multitarget Fire Tap per hit (N4 = four taps), 34 frames apart. The
 * attacks left when the blessing ends are ordinary ones, after her fall
 */
function tapString(
  ctx: SimContext,
  s: ChascaState,
  count: number,
  chained: boolean
): ActionResult {
  const left = s.blessingEnd! - ctx.now
  let start = 0
  let taps = 0
  let speed = 0
  const normalStarts: NormalStateStart[] = []
  for (;;) {
    normalStarts.push({
      offset: start,
      index: SPECIAL_NORMAL,
      delays: [5, 0],
    })
    ctx.queueFrom(start)
    // gcsim: windup 7 frames, none when chained into a Normal Attack. Damage: the sheet's Multitarget
    // Fire Tap node (gcsim applies its 1-Hit DMG table to the tap instead)
    const windup = taps === 0 && !chained ? 7 : 0
    if (windup) ctx.frameTrace?.windups.push({ at: start, frames: windup })
    if (start + windup + 11 <= left)
      ctx.hit(start + windup + 11, {
        path: ['skill', 'pressDmg'],
        tag: 'normal',
        nightsoul: true,
        element: 'anemo',
        applies: true,
        icd: GROUP_EXTRA,
        label: `Multitarget Fire Tap ${taps + 1}`,
      })
    speed = ctx.normalAttackSpeed(taps > 0)
    taps++
    const next = start + atkSpdAdjust(34, speed)
    if (taps === count || next >= left) break
    start = next
  }
  const cancel = (frames: number) => start + atkSpdAdjust(frames, speed)
  const lead = orFall(
    {
      normalStarts,
      frames: cancel(39),
      framesInto: {
        normal: cancel(34),
        skill: cancel(31),
        burst: cancel(11),
        dash: cancel(11),
      },
    },
    left
  )
  if (taps < count) s.lastStart += lead.framesInto!.normal!
  return joined(ctx, lead, count - taps, (c, n) => groundString(c, n, 5))
}

/** When each of the six shells is loaded, from the end of the windup */
const LOAD = [21, 38, 56, 70, 91, 108]

/**
 * The charged attack in the blessing: a Shadowhunt (six bullets loaded, or `count`: "CA[bullets=4]",
 * then fired from the back)
 */
function aimInBlessing(
  ctx: SimContext,
  s: ChascaState,
  chained: boolean,
  count = 6
): ActionResult {
  const now = ctx.now
  const c = ctx.constellation('Chasca')
  // gcsim: windup 11 frames, none when chained into a normal attack, aim, skill or burst
  const windup = chained ? 0 : 11
  ctx.frameTrace?.windups.push({ at: 0, frames: windup })
  // C6 Fatal Rounds, consumed by this charge: instant reload, and +120% CRIT DMG on the shells
  // (gcsim requires all six bullets then)
  const fatal = c >= 6 && now < s.fatalUntil
  if (fatal) {
    s.fatalUntil = -1
    if (count < 6)
      ctx.note(
        'Chasca: a Shadowhunt during Fatal Rounds loads all six bullets (gcsim requires it).'
      )
    count = 6
  }
  const load = fatal
    ? [1, 2, 2, 3, 3, 4]
    : c >= 6
      ? [14, 28, 42, 55, 69, 83]
      : LOAD
  const full = load[count - 1] + windup
  // the blessing ending while she loads, what is loaded 10 frames later is fired then
  const left = s.blessingEnd! - now
  const fire = Math.min(full, left + 10)
  count = load.slice(0, count).filter((t) => t + windup <= fire).length
  const bullets = shadowhuntBullets(ctx, c).slice(0, count)
  // C6: A1's Spiritbinding Conversion (the 3rd bullet, and the 2nd at C1) starts Fatal Rounds
  // when the converted bullet loads (3 s, once per 3 s). gcsim starts it on any non-Anemo bullet,
  // including the 4th to 6th; the game text, only on the conversion.
  if (c >= 6 && bullets[2] !== undefined && bullets[2] !== 'anemo') {
    const t = now + load[c >= 1 ? 1 : 2] + windup
    if (t >= s.fatalIcdUntil) {
      s.fatalIcdUntil = t + 180
      s.fatalUntil = t + 180
    }
  }
  const shots = [4, 7, 10, 13, 16, 19].slice(0, count)
  // This shot's own buffs, fixed at the shot: A1's Shining DMG bonus and C6's +120% CRIT DMG
  // on both kinds of shells (gcsim applies the C6 buff to their snapshot)
  const states = [
    {
      owner: 'Chasca' as const,
      path: ['Chasca', 'a1InMultitarget'],
      value: bullets.some((el) => el !== 'anemo') ? 'on' : '',
    },
    {
      owner: 'Chasca' as const,
      path: ['Chasca', 'c6FatalRounds'],
      value: fatal ? 'on' : '',
    },
  ]
  let c2Done = false
  shots.forEach((frame, i) => {
    // the last loaded bullet is fired first; the shells count as Charged Attack DMG
    const el = bullets[count - 1 - i]
    const t = fire + frame
    if (el === 'anemo') {
      ctx.hit(t, {
        path: ['skill', 'shellDmg'],
        tag: 'charged',
        nightsoul: true,
        element: 'anemo',
        applies: true,
        icd: GROUP_EXTRA,
        icdGroup: 'ChascaShadowhunt',
        label: 'Shadowhunt Shell',
        states,
      })
      return
    }
    ctx.hit(t, {
      path: ['skill', `shiningShellDmg_${el}`],
      tag: 'charged',
      nightsoul: true,
      element: el,
      applies: true,
      icd: GROUP_BASE,
      icdGroup: 'ChascaShining',
      label: `Shining Shadowhunt Shell (${el})`,
      states,
    })
    // C2: one extra hit per shot, a frame after the first Shining hit (Charged Attack DMG)
    if (c >= 2 && !c2Done) {
      c2Done = true
      ctx.hit(t + 1, {
        path: ['constellation2', el],
        tag: 'charged',
        nightsoul: true,
        element: el,
        applies: true,
        icd: 'none',
        label: 'Shining Shadowhunt Shell (C2)',
      })
    }
  })
  return orFall(
    {
      frames: full + 19,
      framesInto: { charged: full + 18, burst: full + 14, dash: full },
    },
    left,
    { delay: 29, max: full + 60 }
  )
}

export const kit = defineKit({
  characterKey: 'Chasca',
  element: 'anemo',
  // (random bullet elements: rotations with her are averaged over seeded samples)
  sampled: true,
  source: `${GCSIM}/chasca`,
  nightsoul(ctx, s: ChascaState) {
    return {
      active: s.blessingEnd !== undefined && ctx.now < s.blessingEnd,
      points: Math.max(0, (((s.blessingEnd ?? ctx.now) - ctx.now) * 80) / 600),
      max: 80,
    }
  },
  simOnlyBuffs: rotationBuffsOf('Chasca', {
    a1InMultitarget: 0,
    c6FatalRounds: 6,
  }),
  // (all six loaded, they go off by themselves)
  chargeLetGo: (s: ChascaState, action, at) =>
    s.blessingEnd === undefined || at >= s.blessingEnd
      ? AIMED_CHARGE
      : action.bullets && action.bullets < 6
        ? LOAD[action.bullets - 1]
        : undefined,
  init: (): ChascaState => ({
    blessingEnd: undefined,
    gen: 0,
    plungeFrom: 0,
    plungeUntil: 0,
    endedAt: -1,
    lastStart: -1,
    fatalUntil: -1,
    fatalIcdUntil: -1,
    nsBurstIcdUntil: -1,
  }),
  // In Nightsoul's Blessing her normal and charged attacks are Multitarget Fire (tap and hold),
  // her E ends the blessing and her Q is cast in the air, each with frames of its own
  variant(ctx, s: ChascaState, action) {
    if (s.blessingEnd === undefined || ctx.now >= s.blessingEnd)
      return undefined
    const mode = "Nightsoul's Blessing"
    switch (action.kind) {
      case 'normal':
        return { key: 'nightsoul', label: 'Multitarget Fire (Tap)', mode }
      case 'charged':
        return { key: 'nightsoul', label: 'Multitarget Fire (Hold)', mode }
      case 'skill':
        return {
          key: 'nightsoul',
          label: "Spirit Reins, Shadow Hunt (ends Nightsoul's Blessing)",
          mode,
        }
      case 'burst':
        return { key: 'nightsoul', label: "Soul Reaper's Fatal Round", mode }
      default:
        return undefined
    }
  },
  staminaCost: (ctx, s: ChascaState, action) =>
    action.kind === 'dash' &&
    s.blessingEnd !== undefined &&
    ctx.now < s.blessingEnd
      ? 0
      : undefined,
  act(ctx, s: ChascaState, action, previous) {
    const now = ctx.now
    const kind = previous?.kind
    const inBlessing = s.blessingEnd !== undefined && now < s.blessingEnd
    // the blessing ended during her last action
    const fell = s.lastStart < s.endedAt
    s.lastStart = now
    switch (action.kind) {
      case 'normal': {
        if (inBlessing)
          return tapString(ctx, s, action.count ?? 1, kind === 'normal')
        // gcsim: windup 5 frames, none when chained into a Normal Attack or an aim
        const chained = !fell && (kind === 'normal' || kind === 'charged')
        return groundString(ctx, action.count ?? 1, chained ? 0 : 5)
      }
      case 'charged': {
        if (inBlessing)
          return aimInBlessing(
            ctx,
            s,
            kind === 'normal' ||
              kind === 'charged' ||
              kind === 'skill' ||
              kind === 'burst',
            action.bullets
          )
        // not in the blessing: the Fully-Charged Aimed Shot (gcsim's default hold)
        ctx.hit(96, {
          path: ['charged', 'fullyAimed'],
          tag: 'charged',
          element: 'anemo',
          applies: true,
          label: 'Fully-Charged Aimed Shot',
        })
        return { frames: 96, framesInto: { dash: 86, jump: 86 } }
      }
      case 'skill': {
        if (inBlessing) {
          // pressing the skill again ends the blessing; its cooldown starts now
          s.gen++
          endBlessing(ctx, s)
          return orFall(
            { cooldown: { key: 'skill', frames: SKILL_CD }, frames: 0 },
            0
          )
        }
        ctx.hit(3, {
          path: ['skill', 'activationDmg'],
          tag: 'skill',
          nightsoul: true,
          element: 'anemo',
          applies: true,
          label: 'Spirit Reins, Shadow Hunt (Resonance)',
        })
        // Nightsoul Blessing: its points drain to zero at BLESSING frames (the cooldown starts then)
        s.gen++
        const gen = s.gen
        s.blessingEnd = now + BLESSING
        ctx.at(BLESSING, (c2) => {
          if (s.gen === gen) endBlessing(c2, s)
        })
        return {
          cooldown: { key: 'skill', frames: BLESSING + SKILL_CD },
          frames: 623,
          framesInto: {
            normal: 6,
            charged: 17,
            burst: 6,
            skill: 27,
            dash: 6,
            swap: BLESSING + 23,
          },
        }
      }
      case 'burst': {
        ctx.hit(96, {
          path: ['burst', 'galeSplittingDmg'],
          tag: 'burst',
          nightsoul: true,
          element: 'anemo',
          applies: true,
          label: 'Galesplitting Soulseeker Shell',
        })
        // six Soulseeker shells: the first min(6, 2 x party PHEC) are Radiant (the party's elements,
        // shuffled as gcsim does), the rest Anemo
        const pool = [...phecPool(ctx), ...phecPool(ctx)]
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.min(i, Math.floor(ctx.random() * (i + 1)))
          ;[pool[i], pool[j]] = [pool[j], pool[i]]
        }
        const radiant = Math.min(6, pool.length)
        const hitmarks = [103, 139, 147, 153, 157, 160]
        hitmarks.forEach((t, i) => {
          if (i < radiant) {
            const el = pool[i % pool.length]
            // C4: 1.5 Energy as each Radiant Soulseeker Shell hits
            if (ctx.constellation('Chasca') >= 4)
              flatEnergy(ctx, t, 1.5, 'Chasca C4')
            ctx.hit(t, {
              path: ['burst', `radiantDmg_${el}`],
              tag: 'burst',
              nightsoul: true,
              element: el,
              applies: true,
              icd: GROUP_BURST,
              icdGroup: 'ChascaBurst',
              label: `Radiant Soulseeker Shell (${el})`,
            })
          } else
            ctx.hit(t, {
              path: ['burst', 'shellDmg'],
              tag: 'burst',
              nightsoul: true,
              element: 'anemo',
              applies: true,
              icd: GROUP_BURST,
              icdGroup: 'ChascaBurst',
              label: 'Soulseeker Shell',
            })
        })
        // C4: the first shell to hit adds a Radiant Shadowhunt Shell (once per Burst)
        const first = pool[0]
        if (ctx.constellation('Chasca') >= 4 && first && radiant > 0)
          ctx.hit(hitmarks[0] + 1, {
            path: ['constellation4', first],
            // (Charged Attack DMG, the game text)
            tag: 'charged',
            nightsoul: true,
            element: first,
            applies: true,
            icd: 'none',
            label: 'Radiant Shadowhunt Shell (C4)',
          })
        // gcsim: 102 frames in, a plunge is available if the blessing is over
        ctx.at(BURST_FALL, (c2) => {
          if (s.blessingEnd === undefined) {
            s.plungeFrom = c2.now
            s.plungeUntil = c2.now + PLUNGE_WINDOW
          }
        })
        if (inBlessing)
          return orFall(
            {
              cooldown: { key: 'burst', frames: 900 },
              frames: 111,
              framesInto: { normal: 106, skill: 104, dash: 103 },
            },
            s.blessingEnd! - now,
            { from: BURST_FALL }
          )
        return {
          cooldown: { key: 'burst', frames: 900 },
          frames: 114,
          framesInto: {
            normal: 99,
            charged: 100,
            skill: 102,
            dash: 101,
            jump: 100,
            swap: 98,
          },
        }
      }
      case 'dash': {
        if (!inBlessing) return { frames: 22, framesInto: { jump: 3 } }
        const end = s.blessingEnd ?? now
        if (end - now <= DASH_COST) {
          // the points run out on the dash: the blessing ends here
          s.gen++
          endBlessing(ctx, s)
          return orFall(
            { cooldown: { key: 'skill', frames: SKILL_CD }, frames: 22 },
            0
          )
        }
        // the dash spends 13.3 points: the blessing (and so the cooldown) ends earlier
        const newEnd = end - DASH_COST
        s.blessingEnd = newEnd
        s.gen++
        const gen = s.gen
        ctx.at(newEnd - now, (c2) => {
          if (s.gen === gen) endBlessing(c2, s)
        })
        return orFall(
          {
            cooldown: { key: 'skill', frames: newEnd - now + SKILL_CD },
            frames: 22,
          },
          newEnd - now
        )
      }
      case 'jump':
        if (inBlessing)
          return {
            frames: 0,
            failed:
              'Chasca: no jump in the Nightsoul Blessing (gcsim has none)',
          }
        return templateJump('lady', 'bow', previous, ctx)
      case 'plunge': {
        if (now < s.plungeFrom || now >= s.plungeUntil)
          return {
            frames: 0,
            failed:
              'Chasca: plunge only after the Nightsoul Blessing ends (26 frames)',
          }
        s.plungeUntil = now
        ctx.hit(50, {
          path: ['plunging', 'low'],
          tag: 'plunge',
          element: 'physical',
          applies: true,
          label: 'Low Plunge',
        })
        return {
          frames: 80,
          framesInto: { normal: 69, skill: 66, burst: 66, dash: 52, swap: 67 },
        }
      }
      default:
        return { frames: 30 }
    }
  },
  // The Elemental Skill's cooldown only starts when the blessing ends: pressing it inside is free
  cooldownKey: (s: ChascaState, action) => {
    if (action.kind === 'burst') return 'burst'
    if (action.kind === 'skill' && s.blessingEnd === undefined) return 'skill'
    return undefined
  },
  onNightsoulBurst(ctx) {
    // A4 Nightsoul Burst: an Elemental hit starts a Burning Shadowhunt Shot 60 frames later. Team ICD
    // 18 s (one Natlan character assumed); its element is a random unique party PHEC element, else
    // Anemo
    const unique = PHEC.filter((e) => ctx.partyCount(e) > 0)
    const el: HitElement = unique.length ? pick(ctx, unique) : 'anemo'
    ctx.hit(60, {
      characterKey: 'Chasca',
      path: ['passive2', el],
      // (Charged Attack DMG, the game text)
      tag: 'charged',
      nightsoul: true,
      element: el,
      applies: true,
      label: 'Burning Shadowhunt Shot (A4)',
      snapshotDelay: 0,
    })
  },
})
