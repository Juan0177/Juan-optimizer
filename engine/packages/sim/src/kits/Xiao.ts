import { allStats } from '@genshin-optimizer/gi/stats'
import { betaKits, partyHasAccord } from '../enlightened'
import type { ActionResult, SimContext } from '../types'
import { defineKit } from '../types'
import {
  airbornePlunge,
  flatEnergy,
  GCSIM,
  type NormalHit,
  normalString,
  rotationBuffsOf,
  templateJump,
  withHitlag,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/xiao, main as of 2026-11-10. */

const xiaoNormals: NormalHit[] = [
  {
    hitmarks: [4, 17],
    hitlag: [0, 5],
    toNormal: 25,
    toCharged: 26,
    toAbil: 17,
    frames: 26,
  },
  {
    hitmarks: [15],
    hitlag: [5],
    toNormal: 22,
    toCharged: 27,
    toAbil: 15,
    frames: 27,
  },
  {
    hitmarks: [15],
    hitlag: [5],
    toNormal: 26,
    toCharged: 38,
    toAbil: 15,
    frames: 38,
  },
  {
    hitmarks: [14, 31],
    hitlag: [2, 5],
    toNormal: 39,
    toCharged: 42,
    toAbil: 31,
    frames: 42,
  },
  {
    hitmarks: [16],
    hitlag: [5],
    toNormal: 24,
    toCharged: 30,
    toAbil: 16,
    frames: 30,
  },
  {
    hitmarks: [39],
    hitlag: [6],
    toNormal: 79,
    toCharged: 79,
    toAbil: 39,
    frames: 79,
  },
]
/** In Bane of All Evil N1's first hit has hitlag of its own (gcsim's Snapshot: 0.01 s) */
const xiaoBurstNormals: NormalHit[] = xiaoNormals.map((hit, i) =>
  i === 0 ? { ...hit, hitlag: [1, 5] } : hit
)

/** Bane of All Evil: 15 s, plus its 57-frame start */
const BANE_FRAMES = 957
/** Bane of All Evil's drain, a share of current HP each second, by Burst level */
const BANE_DRAIN = allStats.char.skillParam.Xiao.burst[1]

type Plunge = {
  hitmark: number
  collision: number
  frames: number
  into: NonNullable<ActionResult['framesInto']>
}
/**
 * gcsim's plunge tables: in Bane of All Evil, from Xianyun's airborne jump, or both. (gcsim's low
 * plunge in the burst lands at the high plunge's 46 frames; the collision hit comes 6 frames before
 * the low plunge's hitmark.)
 */
const PLUNGES: Record<
  'burst' | 'xianyun' | 'xianyunBurst',
  Record<'low' | 'high', Plunge>
> = {
  burst: {
    low: {
      hitmark: 46,
      collision: 38,
      frames: 62,
      into: { normal: 60, skill: 59, dash: 60, jump: 61 },
    },
    high: {
      hitmark: 46,
      collision: 38,
      frames: 66,
      into: { normal: 61, jump: 65, swap: 64 },
    },
  },
  xianyun: {
    low: {
      hitmark: 45,
      collision: 39,
      frames: 73,
      into: { normal: 59, skill: 58, burst: 58, dash: 58, jump: 58, swap: 62 },
    },
    high: {
      hitmark: 46,
      collision: 39,
      frames: 75,
      into: { normal: 60, skill: 60, burst: 61, dash: 62, jump: 60, swap: 63 },
    },
  },
  xianyunBurst: {
    low: {
      hitmark: 46,
      collision: 40,
      frames: 73,
      into: { normal: 59, skill: 58, burst: 58, dash: 59, jump: 60, swap: 62 },
    },
    high: {
      hitmark: 47,
      collision: 40,
      frames: 75,
      into: { normal: 61, skill: 62, burst: 62, dash: 62, jump: 62, swap: 64 },
    },
  },
}

interface XiaoState {
  /** Bane of All Evil (Q) is up: its normals, charged and plunge are Anemo */
  inQ: boolean
  /** The cast of the current Bane of All Evil (its timers check it) */
  qTok: number
  /** A4: Lemniscatic Wind Cycling stacks, and the cast whose 7 s they run on */
  a4Stacks: number
  a4Tok: number
  /** Frames his high plunge starts after the last jump's plunge cancel (the low plunge's) */
  highLead: number
  /** Enlightened A1: the 5% steps from his plunge and Skill hits in this Bane, and the next frame one counts */
  a1Hits: number
  a1HitReady: number
  /** Accord: Feathered Fight stacks, all until featheredEnd */
  feathered: number
  featheredEnd: number
  /** Enlightened C1: its Energy's 15 s cooldown ends */
  c1Ready: number
  /** Enlightened C2: CRIT DMG stacks, all until c2End */
  c2Stacks: number
  c2End: number
  /** Enlightened C6: until this frame his Skill ignores its cooldown (no charge used) */
  c6FreeUntil: number
  /** Grand Accord's 50 Energy, once per combat */
  grandAccordEnergy: boolean
}

/** Enlightened C2 (7.3.52's text; no reference sim yet): 40% CRIT DMG for 15 s per loss of HP, 3 stacks */
const C2_FRAMES = 900
const C2_MAX = 3

/**
 * Enlightened C2: each loss of HP on the field, Bane of All Evil's drain among them, gives a CRIT
 * DMG stack and refreshes the others
 */
function gainC2(ctx: SimContext, s: XiaoState) {
  if (!betaKits || ctx.constellation('Xiao') < 2) return
  s.c2Stacks = Math.min(C2_MAX, s.c2Stacks + 1)
  const end = ctx.now + C2_FRAMES
  s.c2End = end
  ctx.state('Xiao', ['Xiao', 'c2CritStack'], `${s.c2Stacks}`)
  ctx.at(C2_FRAMES, (c) => {
    if (s.c2End !== end) return
    s.c2Stacks = 0
    c.state('Xiao', ['Xiao', 'c2CritStack'], '')
  })
}

/**
 * Enlightened C6: "for the next 1s, he may use Lemniscatic Wind Cycling while ignoring its CD".
 * Three in a row fit, the third 60 to 68 frames after the impact (gcsim and kqmsim: 72 frames too)
 */
const C6_FREE_FRAMES = 72

/** Enlightenment: Lazuli (game files 7.3.51; no reference sim yet): Feathered Fight lasts 12 s, 3 stacks */
const FEATHERED_FRAMES = 720
const FEATHERED_MAX = 3
/** Enlightened C1: his ATK bonus after gaining it */
const C1_ATK_FRAMES = 600
/** Its hits land this long after the plunge's impact (at C6 the first stack's, then the others') */
const FEATHERED_DELAY = 18
const FEATHERED_NEXT_DELAY = 30

function endBurst(ctx: SimContext, s: XiaoState) {
  s.inQ = false
  ctx.state('Xiao', ['Xiao', 'inBurst'], '')
  ctx.state('Xiao', ['Xiao', 'a1BurstStack'], '')
  if (s.a1Hits) {
    s.a1Hits = 0
    ctx.state('Xiao', ['Xiao', 'a1HitStack'], '')
  }
}

/** Accord: a Skill or Burst cast gives a Feathered Fight stack and refreshes the others (C1: ATK too) */
function gainFeathered(ctx: SimContext, s: XiaoState) {
  if (!betaKits || !partyHasAccord(ctx.members)) return
  if (ctx.now >= s.featheredEnd) s.feathered = 0
  s.feathered = Math.min(FEATHERED_MAX, s.feathered + 1)
  s.featheredEnd = ctx.now + FEATHERED_FRAMES
  if (ctx.constellation('Xiao') >= 1)
    ctx.buff('Xiao', ['Xiao', 'c1Feathered'], 'on', 0, C1_ATK_FRAMES, {
      hitlag: 'recipient',
    })
}

/**
 * Accord: an Anemo plunge's ground impact spends a Feathered Fight stack for an AoE Anemo hit (450%
 * ATK, Plunging DMG) 0.3 s later. C6 spends all of them instead, 250% ATK per stack and no 450% hit
 * (game files: C6's stacks fire only their own attacks), plus a Skill charge; C1 30 Energy (once
 * every 15 s)
 */
function spendFeathered(ctx: SimContext, s: XiaoState) {
  if (!s.feathered || ctx.now >= s.featheredEnd) return
  const c = ctx.constellation('Xiao')
  const spent = c >= 6 ? s.feathered : 1
  s.feathered -= spent
  for (let k = 0; k < spent; k++)
    ctx.hit(k ? FEATHERED_NEXT_DELAY : FEATHERED_DELAY, {
      characterKey: 'Xiao',
      path:
        c >= 6
          ? ['constellation6', 'featheredDmg']
          : ['lockedPassive', 'featheredDmg'],
      tag: 'plunge',
      element: 'anemo',
      applies: true,
      icd: 'none',
      label: c >= 6 ? 'Feathered Fight (C6)' : 'Feathered Fight',
    })
  // C6: a Skill charge, and for the next 1 s his Skill ignores its cooldown (kqmsim's C6 status:
  // no charge used, no cooldown)
  if (c >= 6) {
    ctx.resetCooldown('skill', 1, 'Xiao')
    s.c6FreeUntil = ctx.now + C6_FREE_FRAMES
  }
  if (c >= 1 && ctx.now >= s.c1Ready) {
    s.c1Ready = ctx.now + 900
    flatEnergy(ctx, 0, 30, 'Xiao C1 (Feathered Fight)', { owner: 'Xiao' })
  }
}

export const kit = defineKit({
  characterKey: 'Xiao',
  element: 'anemo',
  plungeHeights: true,
  source: `${GCSIM}/xiao`,
  simOnlyBuffs: rotationBuffsOf('Xiao', {}, { c1Feathered: 1 }),
  init: (): XiaoState => ({
    inQ: false,
    qTok: -1,
    a4Stacks: 0,
    a4Tok: -1,
    highLead: 0,
    a1Hits: 0,
    a1HitReady: -1,
    feathered: 0,
    featheredEnd: -1,
    c1Ready: -1,
    c2Stacks: 0,
    c2End: -1,
    c6FreeUntil: -1,
    grandAccordEnergy: false,
  }),
  // (Enlightened C6: a Skill in its free second waits for no charge)
  cooldownKey: (s: XiaoState, action, now) =>
    action.kind === 'burst'
      ? 'burst'
      : action.kind === 'skill' && now >= s.c6FreeUntil
        ? 'skill'
        : undefined,
  // Lemniscatic Wind Cycling: 2 charges (3 at C1), recharged one after another
  charges: (cons) => ({ skill: cons >= 1 ? 3 : 2 }),
  // In Bane of All Evil his jump is the Yaksha's high jump; under Xianyun's Adeptal Assistance his
  // plunge is the assisted one (gcsim's tables from Xianyun): each with frames of its own
  variant(ctx, s: XiaoState, action) {
    const assisted = ctx.hasBuff('Xianyun', ['Xianyun', '_airborne'])
    if (action.kind === 'jump' && s.inQ && !assisted)
      return { key: 'bane', label: 'High Jump', mode: 'Bane of All Evil' }
    if (action.kind === 'plunge' && assisted)
      return {
        key: 'airborne',
        label: action.height === 'high' ? 'High Plunge' : 'Low Plunge',
        mode: 'Adeptal Assistance',
      }
    return undefined
  },
  act(ctx, s: XiaoState, action, previous) {
    const inQ = s.inQ
    // Bane of All Evil makes normal, charged and plunging attacks Anemo (the sheet's inBurst)
    const convert = () => (s.inQ ? ({ element: 'anemo' } as const) : undefined)
    switch (action.kind) {
      case 'normal':
        return normalString(
          inQ ? xiaoBurstNormals : xiaoNormals,
          action.count ?? 1,
          (i, d) =>
            ctx.hit(d, {
              path: ['normal', `${i}`],
              tag: 'normal',
              element: 'physical',
              convert,
              applies: true,
              icd: 'normal',
              label: `N${i + 1}`,
            }),
          ctx
        )
      case 'charged': {
        ctx.hit(16, {
          path: ['charged', 'dmg1'],
          tag: 'charged',
          element: 'physical',
          applies: true,
          // gcsim: charged attacks share the normal attacks' ICD during Bane of All Evil
          icd: inQ ? 'normal' : 'ExtraAttack',
          convert,
          label: 'Charged Attack',
        })
        // gcsim: 0.02 s of hitlag (0.04 s in Bane of All Evil) plus the 0.06 s defense halt
        const hitlag = inQ ? 6 : 5
        ctx.hit(16, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: hitlag,
          label: 'Melee hitlag',
        })
        return withHitlag(
          {
            frames: 45,
            framesInto: { skill: 38, burst: 37, dash: 16, jump: 16, swap: 43 },
          },
          { hitmarks: [16], hitlag: [hitlag] }
        )
      }
      case 'skill': {
        const free = ctx.now < s.c6FreeUntil
        gainFeathered(ctx, s)
        ctx.hit(4, {
          path: ['skill', 'press'],
          tag: 'skill',
          element: 'anemo',
          applies: true,
          icd: 'XiaoDash',
          // (gcsim: stats at the cast)
          snapshotDelay: 0,
          label: 'Lemniscatic Wind Cycling',
        })
        // A4 (assumed unlocked): each use adds a stack for the next uses, 15 frames after the cast
        // (up to 3); a new stack refreshes the 7 s of them all (on his clock: gcsim's hitlag)
        ctx.at(15, (c) => {
          const tok = c.now
          s.a4Stacks = Math.min(3, s.a4Stacks + 1)
          s.a4Tok = tok
          c.state('Xiao', ['Xiao', 'a4SkillStack'], `${s.a4Stacks}`)
          c.atCharacter('Xiao', 420, (c2) => {
            if (s.a4Tok !== tok) return
            s.a4Stacks = 0
            c2.state('Xiao', ['Xiao', 'a4SkillStack'], '')
          })
        })
        return {
          // no particles inside Bane of All Evil (game DevilDash_DropBall_Handler): not a use
          ...(!free && {
            cooldown: { key: 'skill', frames: 600, ...(inQ && { use: false }) },
          }),
          frames: 37,
          framesInto: { normal: 24, skill: 24, burst: 24, dash: 35, swap: 35 },
        }
      }
      case 'burst': {
        // Bane of All Evil has no damage of its own (its HP drain hits no one). It lasts 15 s and
        // its 57-frame start on his clock (gcsim's hitlag), or until he leaves the field.
        const tok = ctx.now
        s.inQ = true
        s.qTok = tok
        gainFeathered(ctx, s)
        ctx.state('Xiao', ['Xiao', 'inBurst'], 'inBurst')
        // A1: +5% DMG, and 5% more every 3 s (up to 25%)
        ctx.state('Xiao', ['Xiao', 'a1BurstStack'], '0')
        for (let k = 1; k < 5; k++)
          ctx.at(180 * k, (c) => {
            if (s.inQ && s.qTok === tok)
              c.state('Xiao', ['Xiao', 'a1BurstStack'], `${k}`)
          })
        ctx.atCharacter('Xiao', BANE_FRAMES, (c) => {
          if (s.qTok === tok && s.inQ) endBurst(c, s)
        })
        // its drain: each second from the start's end (world time, kqmsim xiao/burst.go)
        const level =
          ctx.calculate('Xiao', ['total', 'burstIndex']) ??
          9 + (ctx.constellation('Xiao') >= 5 ? 3 : 0)
        const drain =
          BANE_DRAIN[
            Math.min(BANE_DRAIN.length - 1, Math.max(0, Math.round(level)))
          ]
        for (let at = 117; at < BANE_FRAMES; at += 60)
          ctx.at(at, (c) => {
            if (!s.inQ || s.qTok !== tok) return
            c.drainHp('Xiao', drain, 0, { ofCurrent: true })
            gainC2(c, s)
          })
        return {
          cooldown: { key: 'burst', frames: 1080, delay: 29 },
          frames: 82,
          framesInto: { dash: 59, jump: 60, swap: 66 },
        }
      }
      case 'plunge': {
        const assisted = ctx.hasBuff('Xianyun', ['Xianyun', '_airborne'])
        const high = action.height === 'high'
        const p =
          PLUNGES[assisted ? (inQ ? 'xianyunBurst' : 'xianyun') : 'burst'][
            high ? 'high' : 'low'
          ]
        const lead = high && previous?.kind === 'jump' ? s.highLead : 0
        // (a plunge is from a jump: one written without it is played without the jump's frames)
        if (previous?.kind !== 'jump')
          ctx.warn(
            'Xiao: a Plunging Attack needs a jump right before it ("J HP" or "J LP"): one without it is played without the jump’s frames.'
          )
        ctx.hit(lead + p.hitmark, {
          path: ['plunging', high ? 'high' : 'low'],
          tag: 'plunge',
          element: 'physical',
          convert,
          applies: true,
          icd: 'none',
          label: high ? 'High Plunge' : 'Low Plunge',
        })
        if (action.collision)
          ctx.hit(lead + p.collision, {
            path: ['plunging', 'dmg'],
            tag: 'plunge',
            element: 'physical',
            convert,
            icd: 'none',
            label: 'Plunge Collision',
            weight: action.collision,
          })
        return {
          frames: lead + p.frames,
          framesInto: Object.fromEntries(
            Object.entries(p.into).map(([k, v]) => [k, lead + v])
          ),
        }
      }
      case 'dash':
        // a Boy's dash (gcsim's template by body type)
        return { frames: 21, framesInto: { jump: 2 } }
      case 'jump': {
        // In Bane of All Evil his burst jump: the low plunge at 5 frames, the high one at 6.
        // Under Xianyun's buff (in Bane too) the template's airborne jump; otherwise its plain jump
        const assisted = ctx.hasBuff('Xianyun', ['Xianyun', '_airborne'])
        if (inQ && !assisted) {
          s.highLead = 1
          return { frames: 58, framesInto: { plunge: 5 } }
        }
        s.highLead = assisted
          ? airbornePlunge('polearm', 'high') - airbornePlunge('polearm', 'low')
          : 0
        return templateJump('boy', 'polearm', previous, ctx)
      }
      default:
        return { frames: 30 }
    }
  },
  onSwapOut(ctx, s: XiaoState) {
    // Bane of All Evil (and A1) end when he leaves the field
    if (s.inQ) endBurst(ctx, s)
  },
  onStart(ctx) {
    if (betaKits && ctx.constellation('Xiao') >= 2)
      ctx.note(
        "Xiao C2 (Enlightened): Bane of All Evil's HP drain gives a CRIT DMG stack each second; enemy hits are not modelled."
      )
  },
  onHit(ctx, s: XiaoState, hit) {
    if (!betaKits || hit.characterKey !== 'Xiao' || !s.inQ) return
    // Enlightened A1: his plunge and Skill hits in Bane of All Evil add 5% (once every 0.1 s)
    if (
      (hit.tag === 'plunge' || hit.tag === 'skill') &&
      ctx.now >= s.a1HitReady
    ) {
      s.a1HitReady = ctx.now + 6
      if (s.a1Hits < 4)
        ctx.state('Xiao', ['Xiao', 'a1HitStack'], `${++s.a1Hits}`)
    }
    if (
      hit.path[0] === 'plunging' &&
      hit.path[1] !== 'dmg' &&
      hit.element === 'anemo'
    )
      spendFeathered(ctx, s)
  },
  // 50 Energy, once per combat
  onGrandAccord(ctx, s: XiaoState) {
    if (s.grandAccordEnergy) return
    s.grandAccordEnergy = true
    flatEnergy(ctx, 0, 50, 'Xiao (Enlightenment)', { owner: 'Xiao' })
  },
})
