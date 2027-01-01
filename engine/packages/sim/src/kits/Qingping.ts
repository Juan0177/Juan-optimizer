import { allStats } from '@genshin-optimizer/gi/stats'
import { partyHasAccord } from '../enlightened'
import type { RotationAction } from '../parse'
import { FORESIGHT_BUFFS } from '../rotationTokens'
import type { ActionResult, SimContext } from '../types'
import { defineKit } from '../types'
import { GCSIM, type NormalHit, normalString, templateJump } from './common'

/*
 * Qingping (7.4 beta, 10000144): mechanics from the beta's game text (CHS authoritative) and game
 * files, element applications from the game's attack data (Normal Attacks 1U on standard ICD; her
 * Charged Attack, plunges, Skill, Capture and Burst 1U with no ICD); no reference sim has her yet.
 * Measured from hit logs of beta runs: her Skill into her Burst, the Burst, and N2 into a Charged
 * Attack and back. The rest, N3 and most cancels, are Yanfei's frames (gcsim, AGPLv3,
 * internal/characters/yanfei), the nearest 4★ Liyue catalyst.
 */

const params = allStats.char.skillParam.Qingping
const ACTIVE_INTERVAL = Math.round(params.skill[3][0] * 60)
const OFF_FIELD_INTERVAL = Math.round(params.skill[4][0] * 60)
const BOARD_FRAMES = params.skill[5][0] * 60
const SKILL_CD = params.skill[6][0] * 60
const BURST_STONES = params.burst[1]
const BURST_CD = params.burst[2][0] * 60
const C1_EXTEND = params.constellation1[0] * 60
const C1_INTERVAL = params.constellation1[1] * 60
const C4_ENERGY = params.constellation4[0]
const C4_CD = params.constellation4[1] * 60

/** White Stones per Capture (glossary); Subtle Foresight's most stacks (4, 6 with Accord); C2's */
const STONES_PER_CAPTURE = 4
const A1_MAX = 4
const A1_ACCORD_MAX = 6
const C2_MAX = 3
/** Game files: a Capture lands 0.2 s after its 4th White Stone */
const CAPTURE_DELAY = 12
/** The Burst's first White Stone (hit logs: its first Capture comes 40-56 frames after the button) */
const BURST_STONE_START = 18
/** Game files: then one every 0.1 s */
const BURST_STONE_INTERVAL = 6
/** The Skill's hit: the Game Board appears with it, before the Burst it is cancelled into */
const SKILL_HIT = 20
const BURST_HIT = 74
const BURST_FRAMES = 76

const normals: NormalHit[] = [
  { hitmarks: [27], toNormal: 26, toCharged: 21, toAbil: 12, frames: 26 },
  { hitmarks: [20], toNormal: 28, toCharged: 20, toAbil: 16, frames: 28 },
  { hitmarks: [47], toNormal: 73, toCharged: 42, toAbil: 37, frames: 73 },
]

/** Subtle Foresight's buffs (`FORESIGHT_BUFFS`' order): their stacks, and the averaged stone count */
const A1_CONDS = ['a1DmgStacks', 'a1CritRateStacks', 'a1EnerRechStacks']
const A1_AVG_COND = 'a1Avg'
const A1_DEFAULT = FORESIGHT_BUFFS.join(',')

interface Board {
  end: number
  stones: number
  /** The Black Stone on the (one) opponent, spent by the board's first Capture */
  black: boolean
  /** Subtle Foresight's buffs in the order stones grant them (`A1_CONDS` indices), or averaged */
  foresight: number[] | 'average'
  /** Its stacks of each buff, or (averaged) the White Stones counted, a third of a stack of each */
  a1: number[]
  c2: number
  activeReady: number
  offReady: number
}

interface QingpingState {
  board?: Board
  /** Wake-Up Call (A4): the next Capture after her Burst */
  wakeUp: boolean
  /** Subtle Foresight's order, from the last Skill that set one ("E[foresight=crit,er]") */
  foresight: string
  c4Ready: number
}

function endBoard(ctx: SimContext, s: QingpingState) {
  const b = s.board
  if (!b) return
  s.board = undefined
  for (const cond of [...A1_CONDS, A1_AVG_COND])
    ctx.state('Qingping', ['Qingping', cond], '')
  if (b.c2) ctx.state('Qingping', ['Qingping', 'c2Stacks'], '')
}

/**
 * The Black Stone and Wake-Up Call go to the Capture that lands; C2's stack comes a frame after its
 * hit, for the next ones (game files)
 */
function capture(ctx: SimContext, s: QingpingState, b: Board) {
  ctx.at(CAPTURE_DELAY, (c) => {
    const black = b.black
    b.black = false
    const wakeUp = s.wakeUp
    s.wakeUp = false
    c.hit(0, {
      characterKey: 'Qingping',
      path: [
        wakeUp ? 'passive2' : 'skill',
        black ? 'captureBlackDmg' : 'captureDmg',
      ],
      tag: 'skill',
      element: 'cryo',
      applies: true,
      durability: 25,
      icd: 'none',
      label: `Capture${black ? ' (Black Stone)' : ''}${wakeUp ? ' (Wake-Up Call)' : ''}`,
    })
    c.at(1, (c2) => {
      if (s.board !== b || c2.constellation('Qingping') < 2 || b.c2 >= C2_MAX)
        return
      b.c2++
      c2.state('Qingping', ['Qingping', 'c2Stacks'], `${b.c2}`)
    })
  })
}

/** The White Stones her Burst drops at its level */
function burstStones(ctx: SimContext) {
  const level = Math.round(
    ctx.calculate('Qingping', ['total', 'burstIndex']) ??
      9 + (ctx.constellation('Qingping') >= 5 ? 3 : 0)
  )
  return BURST_STONES[Math.min(BURST_STONES.length - 1, Math.max(0, level))]
}

/** A White Stone drops: Subtle Foresight (A1), C4's Energy, a Capture every 4 */
function dropStone(ctx: SimContext, s: QingpingState, b: Board) {
  const max = partyHasAccord(ctx.members) ? A1_ACCORD_MAX : A1_MAX
  if (b.foresight === 'average') {
    if (b.a1[0] < max * A1_CONDS.length) {
      b.a1[0]++
      ctx.state('Qingping', ['Qingping', A1_AVG_COND], `${b.a1[0]}`)
    }
  } else {
    const fewest = Math.min(...b.a1)
    const buff = b.foresight.find((i) => b.a1[i] === fewest)
    if (buff !== undefined && fewest < max) {
      b.a1[buff]++
      ctx.state('Qingping', ['Qingping', A1_CONDS[buff]], `${b.a1[buff]}`)
    }
  }
  if (ctx.constellation('Qingping') >= 4 && ctx.now >= s.c4Ready) {
    s.c4Ready = ctx.now + C4_CD
    ctx.hit(0, {
      characterKey: 'Qingping',
      path: ['_marker', 'flatEnergy', `${C4_ENERGY}`],
      tag: 'other',
      element: 'cryo',
      label: 'Solid Self-Knowledge (C4)',
    })
  }
  b.stones++
  if (b.stones >= STONES_PER_CAPTURE) {
    b.stones -= STONES_PER_CAPTURE
    capture(ctx, s, b)
  }
}

function startBoard(ctx: SimContext, s: QingpingState) {
  endBoard(ctx, s)
  const c1 = ctx.constellation('Qingping') >= 1
  const frames = BOARD_FRAMES + (c1 ? C1_EXTEND : 0)
  const b: Board = {
    end: ctx.now + frames,
    stones: 0,
    black: true,
    foresight:
      s.foresight === 'average'
        ? 'average'
        : s.foresight
            .split(',')
            .map((buff) =>
              FORESIGHT_BUFFS.indexOf(buff as (typeof FORESIGHT_BUFFS)[number])
            ),
    a1: s.foresight === 'average' ? [0] : [0, 0, 0],
    c2: 0,
    activeReady: ctx.now,
    offReady: ctx.now,
  }
  s.board = b
  // (all four decided by the play: a saved conditional never adds to the board's)
  for (const cond of [...A1_CONDS, A1_AVG_COND])
    ctx.state('Qingping', ['Qingping', cond], '')
  ctx.at(frames, (c) => {
    if (s.board === b) endBoard(c, s)
  })
  if (c1)
    for (let t = C1_INTERVAL; t < frames; t += C1_INTERVAL)
      ctx.at(t, (c) => {
        if (s.board === b) dropStone(c, s, b)
      })
}

function act(
  ctx: SimContext,
  s: QingpingState,
  action: RotationAction,
  previous: RotationAction | undefined
): ActionResult {
  switch (action.kind) {
    case 'normal':
      return normalString(
        normals,
        action.count ?? 1,
        (i, d) =>
          ctx.hit(d, {
            path: ['normal', `${i}`],
            tag: 'normal',
            element: 'cryo',
            applies: true,
            icd: 'normal',
            label: `N${i + 1}`,
          }),
        ctx
      )
    case 'charged':
      ctx.hit(63, {
        path: ['charged', 'dmg'],
        tag: 'charged',
        element: 'cryo',
        applies: true,
        durability: 25,
        icd: 'none',
        label: 'Charged Attack',
      })
      return {
        frames: 97,
        framesInto: {
          charged: 96,
          skill: 63,
          burst: 63,
          dash: 51,
          jump: 49,
          swap: 59,
        },
      }
    case 'skill':
      if (action.foresight) s.foresight = action.foresight
      // Battle for the Throne: the Game Board appears with the carving's hit (onHit)
      ctx.hit(SKILL_HIT, {
        path: ['skill', 'dmg'],
        tag: 'skill',
        element: 'cryo',
        applies: true,
        durability: 25,
        icd: 'none',
        label: 'Battle for the Throne',
      })
      return {
        cooldown: { key: 'skill', frames: SKILL_CD, delay: 28 },
        frames: 46,
        framesInto: { charged: 35, burst: 29, dash: 29, jump: 34, swap: 44 },
      }
    case 'burst':
      s.wakeUp = true
      for (let i = 0; i < burstStones(ctx); i++)
        ctx.at(BURST_STONE_START + i * BURST_STONE_INTERVAL, (c) => {
          const b = s.board
          if (b && c.now < b.end) dropStone(c, s, b)
        })
      ctx.hit(BURST_HIT, {
        path: ['burst', 'dmg'],
        blunt: true,
        poiseDamage: 100,
        tag: 'burst',
        element: 'cryo',
        applies: true,
        durability: 25,
        icd: 'none',
        label: 'Phoenix-Wing Formation',
      })
      return {
        cooldown: { key: 'burst', frames: BURST_CD },
        frames: BURST_FRAMES,
      }
    case 'dash':
      return { frames: 20, framesInto: { jump: 4 } }
    case 'jump':
      return templateJump('girl', 'catalyst', previous, ctx)
    case 'plunge':
      ctx.hit(45, {
        path: ['plunging', 'low'],
        tag: 'plunge',
        element: 'cryo',
        applies: true,
        durability: 25,
        icd: 'none',
        label: 'Low Plunge',
      })
      return {
        frames: 65,
        framesInto: {
          normal: 57,
          charged: 46,
          skill: 57,
          burst: 57,
          dash: 45,
          swap: 48,
        },
      }
    default:
      return { frames: 30 }
  }
}

// Game files: any hit on the board drops a White Stone on the cooldowns, her Captures' and her
// Burst's included; only the carving that makes the board does not. Assumed: the one opponent stays
// inside the board. Subtle Foresight's random buff is played in a fixed order instead of sampled:
// each stone goes to the buff with the fewest stacks, first in the order (DMG, CRIT Rate, ER unless
// her Skill sets one); [foresight=average] counts a third of a stack of each per stone (`a1Avg`).
export const kit = defineKit({
  characterKey: 'Qingping',
  element: 'cryo',
  source: `${GCSIM}/yanfei (frames only; mechanics: 7.4 beta game text)`,
  init: (): QingpingState => ({
    wakeUp: false,
    foresight: A1_DEFAULT,
    c4Ready: Number.NEGATIVE_INFINITY,
  }),
  act,
  onHit(ctx, s: QingpingState, hit) {
    if (hit.characterKey === 'Qingping' && hit.path.join('.') === 'skill.dmg') {
      startBoard(ctx, s)
      return
    }
    const b = s.board
    if (!b || ctx.now >= b.end) return
    if (
      hit.path[0].startsWith('_') ||
      hit.path[0] === 'reaction' ||
      hit.damage === false
    )
      return
    // the active character's hits and off-field members' hits drop White Stones on their own
    // cooldowns (the board's: world time)
    if (hit.characterKey === hit.onField) {
      if (ctx.now < b.activeReady) return
      b.activeReady = ctx.now + ACTIVE_INTERVAL
    } else {
      if (ctx.now < b.offReady) return
      b.offReady = ctx.now + OFF_FIELD_INTERVAL
    }
    dropStone(ctx, s, b)
  },
})
