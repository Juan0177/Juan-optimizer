import { getCharEle } from '@genshin-optimizer/gi/stats'
import { betaKits, grandAccordActive, partyHasAccord } from '../enlightened'
import type { ActionResult, SimContext } from '../types'
import { defineKit } from '../types'
import {
  GCSIM,
  type NormalHit,
  normalString,
  particleMarker,
  rotationBuffsOf,
  templateJump,
  turretReady,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/xianyun, main as of 2026-11-10. */
/* 7.4 Enlightened kit (game files 7.3.51, no reference sim yet): A4 twice per 0.4 s and its extra
 * Starwicker hit, C1's extra Storm Pinion, C4's recovered stacks, Accord's +4 s, C6 Accord's DEF
 * shred, Grand Accord's RES shred. */

/** Accord: Stars Gather at Dusk lasts 4 s longer */
const ACCORD_EXTRA = 240
/** Starwicker's Adeptal Assistance stacks */
const STACKS = 8
/** Enlightened A4's window for a second trigger, from the first */
const A4_WINDOW = 24
/** Its extra Starwicker hit: 0.32 s after the plunge's, or 0.12 s after a later second trigger */
const EXTRA_AFTER_STRIKE = 19
const EXTRA_AFTER_TRIGGER = 7

// Normal hits: damage at the hitmark + 10 frames of travel; cancels are from the hitmark
const xianyunNormals: NormalHit[] = [
  { hitmarks: [22], toNormal: 17, toCharged: 17, toAbil: 12, frames: 34 },
  { hitmarks: [24], toNormal: 24, toCharged: 23, toAbil: 14, frames: 38 },
  { hitmarks: [44], toNormal: 40, toCharged: 40, toAbil: 34, frames: 65 },
  { hitmarks: [48], toNormal: 91, toCharged: 93, toAbil: 38, frames: 93 },
]

/** White Clouds at Dawn by press (1st, 2nd, 3rd): the press's frames and its state's duration */
const leapFrames: {
  frames: number
  stateFrames: number
  framesInto: NonNullable<ActionResult['framesInto']>
}[] = [
  {
    frames: 244,
    stateFrames: 220,
    framesInto: {
      normal: 221,
      skill: 14,
      burst: 40,
      dash: 39,
      jump: 41,
      swap: 36,
      plunge: 14,
      walk: 43,
    },
  },
  {
    frames: 243,
    stateFrames: 238,
    framesInto: {
      skill: 15,
      burst: 60,
      dash: 60,
      jump: 60,
      swap: 59,
      plunge: 15,
      walk: 66,
    },
  },
  {
    frames: 178,
    stateFrames: 179,
    framesInto: {
      skill: 128,
      burst: 126,
      dash: 130,
      jump: 129,
      swap: 126,
      plunge: 18,
      walk: 125,
    },
  },
]

/** Driftcloud Wave (the plunge in White Clouds) by leaps 1-3: its damage frame and the plunge's frames */
const driftHitmark = [35, 40, 46]
const driftNodes = ['firstLeapDmg', 'secondLeapDmg', 'thirdLeapDmg']
const driftFrames: {
  frames: number
  framesInto: NonNullable<ActionResult['framesInto']>
}[] = [
  {
    frames: 65,
    framesInto: {
      normal: 57,
      charged: 49,
      skill: 56,
      burst: 54,
      dash: 51,
      jump: 56,
      swap: 49,
    },
  },
  {
    frames: 70,
    framesInto: {
      normal: 60,
      charged: 54,
      skill: 55,
      burst: 61,
      dash: 55,
      jump: 62,
      swap: 53,
    },
  },
  {
    frames: 76,
    framesInto: {
      normal: 66,
      charged: 60,
      skill: 64,
      burst: 67,
      dash: 63,
      jump: 68,
      swap: 62,
    },
  },
]

interface XianyunState {
  /** Presses in the current White Clouds cycle (0: none); its state is up until cycleEnd */
  presses: number
  cycleEnd: number
  /** The press that started the latest state (C: its unused end shortens the cooldown) */
  pressSrc: number
  /** The last action was a White Clouds press (its cooldown is then not waited for) */
  lastE: boolean
  /** Adeptal Assistance stacks (Starwicker), and the airborne buff of Stars Gather at Dusk until airEnd */
  stacks: number
  airEnd: number
  /** Jumped under the airborne buff: a high plunge can follow */
  airborne: boolean
  /** C6: White Clouds at Dawn does not go on cooldown until c6End, for c6Uses more cycles */
  c6End: number
  c6Uses: number
  /** The current cycle started without its cooldown (C6): its Driftcloud Wave drops no particles */
  free: boolean
  /** kqmsim's ICDs (gcsim statuses): a stack's loss, A4 per character, C4's heal */
  clocks: Map<string, number>
  /** Enlightened A4: each character's first trigger, and whether the second followed */
  a4Hits: Map<string, { at: number; second: boolean }>
  /** The frame of the last plunge's own Starwicker hit */
  strike: number
  /** C4 Enlightened: stacks this Starwicker got back from Driftcloud Waves (2 at most) */
  c4Recovered: number
}

/** A White Clouds cycle can start without its cooldown (C6 after the burst) */
const c6Free = (s: XianyunState, now: number) => now < s.c6End && s.c6Uses > 0
/** The next press continues the current cycle */
const cycling = (s: XianyunState, now: number) =>
  s.lastE && s.presses > 0 && s.presses < 3 && now < s.cycleEnd

/** Starwicker spends an Adeptal Assistance stack for a hit `delay` frames from now */
function starwicker(
  ctx: SimContext,
  s: XianyunState,
  delay: number,
  label = 'Starwicker'
) {
  s.stacks--
  ctx.hit(delay, {
    path: ['burst', 'coordinatedDmg'],
    tag: 'burst',
    element: 'anemo',
    applies: true,
    durability: 25,
    icd: 'burst',
    label,
  })
  // Grand Accord: its hits then shred the active member's element's RES by 40% for 4.5 s
  if (betaKits)
    ctx.at(delay, (c) => {
      if (grandAccordActive(c))
        c.buff(
          'Xianyun',
          ['Xianyun', 'grandAccordRes'],
          getCharEle(c.onField),
          1,
          270,
          { hitlag: 'enemy' }
        )
    })
  if (s.stacks === 0) ctx.state('Xianyun', ['Xianyun', '_airborne'], '')
}

/**
 * Enlightened A4: twice per character in the 0.4 s from the first; which trigger this is (0: none).
 * A hit that follows a plunge (Feathered Fight) can only be the second: the first needs the plunge
 */
function a4Trigger(
  s: XianyunState,
  member: string,
  now: number,
  follows: boolean
) {
  const first = s.a4Hits.get(member)
  if (first && now - first.at < A4_WINDOW) {
    if (first.second) return 0
    first.second = true
    return 2
  }
  if (follows) return 0
  s.a4Hits.set(member, { at: now, second: false })
  return 1
}

export const kit = defineKit({
  characterKey: 'Xianyun',
  element: 'anemo',
  gcsimFields: {
    'adeptal-assistance': (ctx, s: XianyunState) =>
      ctx.now < s.airEnd ? s.stacks : 0,
  },
  source: `${GCSIM}/xianyun`,
  simOnlyBuffs: rotationBuffsOf(
    'Xianyun',
    { a1Stacks: 0, c6SkyladderUses: 6 },
    { grandAccordRes: 0, c6DefRed: 6 }
  ),
  init: (): XianyunState => ({
    presses: 0,
    cycleEnd: -1,
    pressSrc: -1,
    lastE: false,
    stacks: 0,
    airEnd: -1,
    airborne: false,
    c6End: -1,
    c6Uses: 0,
    free: false,
    clocks: new Map(),
    a4Hits: new Map(),
    strike: -1,
    c4Recovered: 0,
  }),
  // C1: two charges of White Clouds at Dawn
  charges: (cons) => ({ skill: cons >= 1 ? 2 : 1 }),
  // In Cloud Transmogrification her 2nd and 3rd E (Skyladder leaps) and the plunge (Driftcloud
  // Wave, by the leaps used) have frames of their own; under Adeptal Assistance so does her jump
  variant(ctx, s: XianyunState, action) {
    const mode = 'Cloud Transmogrification'
    const cycle = s.presses > 0 && ctx.now < s.cycleEnd
    switch (action.kind) {
      case 'skill':
        // (as act: a press right after her E continues the cycle)
        return s.lastE && cycle && s.presses < 3
          ? {
              key: `leap${s.presses + 1}`,
              label: `Skyladder (leap ${s.presses + 1})`,
              mode,
            }
          : undefined
      case 'plunge':
        return cycle
          ? {
              key: `driftcloud${s.presses}`,
              label: `Driftcloud Wave (${s.presses} leap${s.presses > 1 ? 's' : ''})`,
              mode,
            }
          : undefined
      case 'jump':
        return ctx.now < s.airEnd && s.stacks > 0
          ? { key: 'airborne', label: 'High Jump', mode: 'Adeptal Assistance' }
          : undefined
      default:
        return undefined
    }
  },
  act(ctx, s: XianyunState, action, previous) {
    const afterE = s.lastE
    s.lastE = false
    switch (action.kind) {
      case 'normal':
        return normalString(
          xianyunNormals,
          action.count ?? 1,
          (i, d) =>
            ctx.hit(d, {
              path: ['normal', `${i}`],
              tag: 'normal',
              element: 'anemo',
              applies: true,
              icd: 'normal',
              label: `N${i + 1}`,
            }),
          ctx
        )
      case 'charged': {
        // out of a normal attack it skips 14 frames of windup
        const windup = previous?.kind === 'normal' ? 14 : 0
        ctx.frameTrace?.windups.push({ at: 0, frames: -windup })
        ctx.hit(66 - windup, {
          path: ['charged', 'dmg'],
          tag: 'charged',
          element: 'anemo',
          applies: true,
          label: 'Charged Attack',
        })
        return {
          frames: 73 - windup,
          framesInto: {
            normal: 62 - windup,
            charged: 61 - windup,
            skill: 62 - windup,
            burst: 61 - windup,
            dash: 56 - windup,
            jump: 56 - windup,
            swap: 56 - windup,
          },
        }
      }
      case 'skill': {
        // a press inside a cycle continues it; otherwise a new cycle starts (12 s cooldown,
        // none within 16 s of the burst at C6, for 8 cycles)
        const cont =
          afterE && s.presses > 0 && s.presses < 3 && ctx.now < s.cycleEnd
        let cooldown: ActionResult['cooldown']
        if (!cont) {
          s.presses = 0
          s.free = ctx.constellation('Xianyun') >= 6 && c6Free(s, ctx.now)
          if (s.free) s.c6Uses--
          else cooldown = { key: 'skill', frames: 720 }
          // Skyladder: one hit per enemy per cycle. (gcsim only hits an enemy whose centre is
          // within 1.5 m of her: not the case for its standard target, so it never hits there)
          ctx.hit(3, {
            path: ['skill', 'trailDmg'],
            tag: 'skill',
            element: 'anemo',
            applies: false,
            durability: 0,
            label: 'Skyladder',
          })
        }
        const press = leapFrames[s.presses]
        s.presses++
        s.cycleEnd = ctx.now + press.stateFrames
        s.lastE = true
        // the state running out without a Driftcloud Wave shortens the next cooldown by 3 s
        const src = ctx.now
        s.pressSrc = src
        ctx.atCharacter('Xianyun', press.stateFrames, (c2) => {
          if (s.pressSrc !== src) return
          s.pressSrc = -1
          c2.reduceCooldown('skill', 180, 'Xianyun')
        })
        if (ctx.constellation('Xianyun') >= 2)
          ctx.buff('Xianyun', ['Xianyun', 'c2AfterSkill'], 'on', 0, 900, {
            hitlag: 'recipient',
          })
        return {
          ...(cooldown ? { cooldown } : {}),
          frames: press.frames,
          framesInto: press.framesInto,
        }
      }
      case 'burst': {
        const extra = partyHasAccord(ctx.members) ? ACCORD_EXTRA : 0
        s.c4Recovered = 0
        ctx.hit(75, {
          path: ['burst', 'instantDmg'],
          tag: 'burst',
          element: 'anemo',
          applies: true,
          durability: 25,
          label: 'Stars Gather at Dusk',
        })
        // 8 Adeptal Assistance stacks and the airborne buff, 16 s from the hit at 75 frames
        // C6: White Clouds at Dawn goes on no cooldown for 16 s from it too (8 cycles at most)
        ctx.at(75, (c) => {
          if (c.constellation('Xianyun') >= 6) {
            s.c6End = c.now + 960
            s.c6Uses = 8
          }
          s.stacks = STACKS
          s.airEnd = c.now + 960 + extra
          c.state('Xianyun', ['Xianyun', '_airborne'], 'on')
          c.at(960 + extra, (c2) =>
            c2.state('Xianyun', ['Xianyun', '_airborne'], '')
          )
        })
        // Register A4 as a simulated conditional; eligible impact hits snapshot it below.
        ctx.buff('Xianyun', ['Xianyun', 'a4HasStacks'], '', 0, 0)
        ctx.hit(75, {
          path: ['_heal', 'burst', 'instantHeal'],
          tag: 'other',
          element: 'anemo',
          weight: ctx.members.length,
          label: 'Stars Gather at Dusk (heal)',
        })
        for (let at = 79; at <= 1039 + extra; at += 150)
          ctx.hit(at, {
            path: ['_heal', 'burst', 'deviceHeal'],
            tag: 'other',
            element: 'anemo',
            weight: ctx.members.length,
            label: 'Starwicker (heal)',
          })
        return {
          cooldown: { key: 'burst', frames: 1080 },
          frames: 103,
          framesInto: {
            normal: 101,
            charged: 102,
            skill: 101,
            dash: 101,
            swap: 99,
            walk: 101,
          },
        }
      }
      case 'plunge': {
        if (s.presses > 0 && ctx.now < s.cycleEnd) {
          // Driftcloud Wave: its damage, then an A1 Boost stack for the party (enemy hit, 20 s)
          const ind = s.presses - 1
          const at = driftHitmark[ind]
          ctx.hit(at, {
            path: ['skill', driftNodes[ind]],
            tag: 'plunge',
            element: 'anemo',
            applies: true,
            durability: 25,
            label: `Driftcloud Wave (${s.presses} leap${s.presses > 1 ? 's' : ''})`,
            // C6: its CRIT DMG +15/35/70% by the Skyladders used (the sheet gates C6)
            states: [
              {
                owner: 'Xianyun',
                path: ['Xianyun', 'c6SkyladderUses'],
                value: `${s.presses}`,
              },
            ],
          })
          // 5 particles, unless the cycle was free (C6)
          if (!s.free) particleMarker(ctx, at, 'Driftcloud Wave particles')
          // C4: a party heal by the leaps used (5 s cooldown)
          if (
            ctx.constellation('Xianyun') >= 4 &&
            turretReady(s.clocks, 'c4', ctx.now + at, 300)
          )
            ctx.hit(at, {
              path: ['_heal', 'constellation4', `heal${s.presses}`],
              tag: 'other',
              element: 'anemo',
              weight: ctx.members.length,
              label: 'Mystery Millet Gourmet (C4 heal)',
            })
          // A1: each hit gives the party a Storm Pinion for 20 s (4 at most, each on its own)
          ctx.buff('Xianyun', ['Xianyun', 'a1Stacks'], '1', at + 1, 1200, {
            hitlag: 'recipient',
            max: 4,
          })
          const cons = ctx.constellation('Xianyun')
          // C1 Enlightened: one more Storm Pinion, once per 0.5 s
          if (
            betaKits &&
            cons >= 1 &&
            turretReady(s.clocks, 'c1', ctx.now + at, 30)
          )
            ctx.buff('Xianyun', ['Xianyun', 'a1Stacks'], '1', at + 1, 1200, {
              hitlag: 'recipient',
              max: 4,
            })
          // C4 Enlightened: Starwicker gets a stack back (2 per Starwicker)
          if (betaKits && cons >= 4)
            ctx.at(at, (c) => {
              if (s.c4Recovered >= 2 || c.now >= s.airEnd) return
              s.c4Recovered++
              if (s.stacks++ === 0)
                c.state('Xianyun', ['Xianyun', '_airborne'], 'on')
            })
          // C6 Accord: the opponent's DEF −30% for 16 s, after the hit
          if (cons >= 6 && partyHasAccord(ctx.members))
            ctx.buff('Xianyun', ['Xianyun', 'c6DefRed'], 'on', at + 1, 960, {
              hitlag: 'enemy',
            })
          s.presses = 0
          s.cycleEnd = -1
          s.pressSrc = -1
          return driftFrames[ind]
        }
        if (s.airborne) {
          // a high plunge (the rotation's plunge; a low plunge is not told apart)
          s.airborne = false
          ctx.hit(46, {
            path: ['plunging', 'high'],
            tag: 'plunge',
            element: 'anemo',
            applies: true,
            durability: 25,
            label: 'High Plunge',
          })
          return {
            frames: 68,
            framesInto: {
              normal: 59,
              charged: 54,
              skill: 59,
              burst: 59,
              dash: 46,
              swap: 51,
            },
          }
        }
        return {
          frames: 0,
          failed:
            'Xianyun: a plunge needs White Clouds at Dawn or a jump under Stars Gather at Dusk',
        }
      }
      case 'dash':
        return { frames: 22, framesInto: { jump: 3 } }
      case 'jump':
        if (ctx.now < s.airEnd && s.stacks > 0) {
          // jumping under the airborne buff: a high plunge can follow (8 frames)
          s.airborne = true
          return { frames: 60, framesInto: { plunge: 8, wait: 4 } }
        }
        s.airborne = false
        // gcsim's template jump (Lady body): a following wait starts at the low-plunge cancel
        return templateJump('lady', 'catalyst', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
  // a plain E's follow-up press is not waited for (see act): the cycle continues
  cooldownKey: (s: XianyunState, action, now) =>
    action.kind === 'skill'
      ? cycling(s, now) || (now < s.c6End && s.c6Uses > 0 && s.c6End > 0)
        ? undefined
        : 'skill'
      : action.kind === 'burst'
        ? 'burst'
        : undefined,
  onSwapOut(_ctx, s: XianyunState) {
    s.lastE = false
  },
  onHit(ctx, s: XianyunState, hit) {
    // Evaluate impact bonuses before consuming a stack, including the eighth impact. One stack per
    // plunge (kqmsim's 3-frame loss ICD: Kazuha's A1 hit and his plunge's are one plunge); A4 once
    // per character every 0.4 s
    if (
      hit.characterKey !== hit.onField ||
      !(hit.tag === 'plunge' || /Low Plunge|High Plunge/.test(hit.label)) ||
      !hit.applies ||
      (hit.durability ?? 25) <= 0 ||
      s.stacks <= 0 ||
      ctx.now >= s.airEnd
    )
      return
    const a4 = () =>
      (hit.states ??= []).push({
        owner: 'Xianyun',
        path: ['Xianyun', 'a4HasStacks'],
        value: 'on',
      })
    if (betaKits) {
      // Enlightened A4: twice per 0.4 s; its second spends a stack for another Starwicker hit
      const follows = hit.path[1] === 'featheredDmg'
      const n =
        hit.tag === 'plunge'
          ? a4Trigger(s, hit.characterKey, ctx.now, follows)
          : 0
      if (n) a4()
      if (!follows && turretReady(s.clocks, 'loss', ctx.now, 3)) {
        s.strike = ctx.now + 5
        starwicker(ctx, s, 5)
      }
      if (n === 2) {
        const at = Math.max(
          s.strike + EXTRA_AFTER_STRIKE,
          ctx.now + EXTRA_AFTER_TRIGGER
        )
        ctx.at(at - ctx.now, (c) => {
          if (s.stacks > 0 && c.now < s.airEnd)
            starwicker(c, s, 0, 'Starwicker (A4, 2nd trigger)')
        })
      }
    } else {
      if (!turretReady(s.clocks, 'loss', ctx.now, 3)) return
      if (
        hit.tag === 'plunge' &&
        turretReady(s.clocks, `a4${hit.characterKey}`, ctx.now, 24)
      )
        a4()
      starwicker(ctx, s, 5)
    }
  },
})
