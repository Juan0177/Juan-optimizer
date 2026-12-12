import { allStats } from '@genshin-optimizer/gi/stats'
import type { ActionResult, SimContext } from '../types'
import { defineKit } from '../types'
import {
  airbornePlunge,
  GCSIM,
  type NormalHit,
  normalString,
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
}

function endBurst(ctx: SimContext, s: XiaoState) {
  s.inQ = false
  ctx.state('Xiao', ['Xiao', 'inBurst'], '')
  ctx.state('Xiao', ['Xiao', 'a1BurstStack'], '')
}

export const kit = defineKit({
  characterKey: 'Xiao',
  element: 'anemo',
  plungeHeights: true,
  source: `${GCSIM}/xiao`,
  init: (): XiaoState => ({
    inQ: false,
    qTok: -1,
    a4Stacks: 0,
    a4Tok: -1,
    highLead: 0,
  }),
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
        label: 'Low Plunge',
        mode: 'Adeptal Assistance',
      }
    return undefined
  },
  act(ctx, s: XiaoState, action, previous) {
    const inQ = s.inQ
    // Bane of All Evil makes normal, charged and plunging attacks Anemo (the sheet's inBurst)
    const element = inQ ? 'anemo' : 'physical'
    switch (action.kind) {
      case 'normal':
        return normalString(
          inQ ? xiaoBurstNormals : xiaoNormals,
          action.count ?? 1,
          (i, d) =>
            ctx.hit(d, {
              path: ['normal', `${i}`],
              tag: 'normal',
              element,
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
          element,
          applies: true,
          // gcsim: charged attacks share the normal attacks' ICD during Bane of All Evil
          icd: inQ ? 'normal' : 'ExtraAttack',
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
          cooldown: { key: 'skill', frames: 600, ...(inQ && { use: false }) },
          frames: 37,
          framesInto: { normal: 24, skill: 24, burst: 24, dash: 35, swap: 35 },
        }
      }
      case 'burst': {
        // Bane of All Evil has no damage of its own (its HP drain is not damage). It lasts 15 s and
        // its 57-frame start on his clock (gcsim's hitlag), or until he leaves the field.
        const tok = ctx.now
        s.inQ = true
        s.qTok = tok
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
            if (s.inQ && s.qTok === tok)
              c.drainHp('Xiao', drain, 0, { ofCurrent: true })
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
        ctx.hit(lead + p.hitmark, {
          path: ['plunging', high ? 'high' : 'low'],
          tag: 'plunge',
          element,
          applies: true,
          icd: 'none',
          label: high ? 'High Plunge' : 'Low Plunge',
        })
        if (action.collision)
          ctx.hit(lead + p.collision, {
            path: ['plunging', 'dmg'],
            tag: 'plunge',
            element,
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
})
