import type { RotationAction } from '../parse'
import type { ActionResult, SimContext, SimHit } from '../types'
import { defineKit } from '../types'
import {
  KQMSIM,
  type NormalHit,
  normalString,
  turretParticles,
  turretReady,
} from './common'

/*
 * Adapted from KQM-git/kqmsim (AGPLv3), commit pinned by KQMSIM, internal/characters/vodyanitsa.
 * Normal attack, charged attack and Burst frames from gcsim (https://github.com/genshinsim/gcsim,
 * AGPLv3), internal/characters/vodyanitsa as of 346047506 (2026-12-14): kqmsim's were its beta
 * estimates. The Skill's from gcsim's count sheet; Song of Ages Past lasts 16 s from the hit (its
 * ten heals there), not gcsim's 1042 frames.
 */
/** Normal and charged attack projectiles: gcsim's default travel (frames) */
const TRAVEL = 10
const normals: NormalHit[] = [
  { hitmarks: [13], toNormal: 20, toCharged: 26, toAbil: 13, frames: 26 },
  { hitmarks: [13], toNormal: 30, toCharged: 28, toAbil: 13, frames: 34 },
  { hitmarks: [23], toNormal: 37, toCharged: 36, toAbil: 23, frames: 48 },
  {
    hitmarks: [34],
    toNormal: 67,
    toCharged: 105,
    toAbil: 34,
    into: { walk: 99 },
    frames: 105,
  },
]
/** An N1 out of her own normal, charged attack or Skill has a 9-frame windup, out of the Burst 2 */
const n1Windup = (prev: RotationAction['kind'] | undefined) =>
  prev === 'normal' || prev === 'charged' || prev === 'skill'
    ? 9
    : prev === 'burst'
      ? 2
      : 0
/** The charged attack's windup: 15 from idle or the Burst, 17 from the Skill, 32 from itself */
const chargedWindup = (prev: RotationAction['kind'] | undefined) =>
  prev === 'normal' || prev === 'dash' || prev === 'jump'
    ? 0
    : prev === 'skill'
      ? 17
      : prev === 'charged'
        ? 32
        : 15
/** Rechitativ's cast hit and Song of Ages Past's start, frames after the press */
const CAST_HIT = 34
interface State {
  /** Turret particle ICDs (kqmsim's particle callbacks): each one's next ready frame */
  particles: Map<string, number>
  skillId: number
  skillEnd: number
  /** C2: "Two Voices in Black and White" lasts until this frame (5 s after each Horn attack) */
  c2End: number
  /** C4: expiry frames of the independent Max HP stacks (max 3) */
  c4Stacks: number[]
  poolEnd: number
  lead: number
  chorus: number
  recentSwirlEnd: number
  /**
   * A Wandering Vortex made during Song of Ages Past is present until this frame (dump
   * `_ABILITY_Vodyanitsa_StarSwirl_Mark`, only while Song is active): only its swirls and its
   * detonation count for A1 and for A4/C2's Stellar Swirl bonuses
   */
  wanderingUntil: number
  /**
   * Her last action, while she stays on the field, and when its animation ends (gcsim's windups;
   * its state lasts through that frame: gcsim ends it once the time passed exceeds the length)
   */
  lastKind?: RotationAction['kind']
  lastEnd: number
  dashed: boolean
}
const state = (c: SimContext, condition: string, value: string) =>
  c.state('Vodyanitsa', ['Vodyanitsa', condition], value)
const markBonus = (hit: SimHit, value: string) => {
  hit.states = [
    ...(hit.states ?? []),
    { owner: 'Vodyanitsa', path: ['Vodyanitsa', 'a4Hit'], value },
  ]
}
function pool(c: SimContext, s: State, hit: SimHit) {
  return (
    c.now < s.poolEnd &&
    (hit.characterKey === c.onField ? s.lead : s.chorus) > 0
  )
}
function spend(c: SimContext, s: State, hit: SimHit) {
  if (hit.characterKey === c.onField) s.lead = Math.max(0, s.lead - 1)
  else s.chorus = Math.max(0, s.chorus - 1)
}
const sharedSwirl = (hit: SimHit) =>
  hit.path[0] === 'reaction' && hit.path[1].startsWith('stellarswirl')
/**
 * A (Wandering) Vortex is present or exploded in the last 5 s: the vortex creation and its
 * detonation both refresh `recentSwirlEnd` (the vortex lives 181 frames).
 */
const recentVortex = (c: SimContext, s: State) => c.now < s.recentSwirlEnd
/**
 * C2 "Two Voices in Black and White" for this hit: Hydro/Cryo CRIT DMG, or Stellar Swirl CRIT DMG
 * while a vortex is present / just exploded. The sheet limits it to the active character below C6.
 */
function markC2(c: SimContext, s: State, hit: SimHit) {
  if (c.constellation('Vodyanitsa') < 2) return
  hit.states = [
    ...(hit.states ?? []),
    {
      owner: 'Vodyanitsa',
      path: ['Vodyanitsa', 'c2State'],
      value: c.now < s.c2End ? (recentVortex(c, s) ? 'vortex' : 'voice') : '',
    },
  ]
}
/** C4 Max HP stacks: each lasts 6 s on its own (max 3) */
function syncC4(c: SimContext, s: State) {
  s.c4Stacks = s.c4Stacks.filter((end) => c.now < end)
  state(c, 'c4State', s.c4Stacks.length ? `above${s.c4Stacks.length}` : '')
}

export const kit = defineKit({
  characterKey: 'Vodyanitsa',
  element: 'hydro',
  source: `${KQMSIM}/vodyanitsa`,
  init: (): State => ({
    particles: new Map(),
    skillId: 0,
    skillEnd: -1,
    c2End: -1,
    c4Stacks: [],
    poolEnd: -1,
    lead: 0,
    chorus: 0,
    recentSwirlEnd: -1,
    wanderingUntil: -1,
    lastEnd: -1,
    dashed: false,
  }),
  onStart(c) {
    for (const condition of [
      'skillSong',
      'skillHit',
      'a1Vortex',
      'a4LeadVocal',
      'a4Chorus',
      'a4Hit',
      'c1Heal',
      'c4State',
    ])
      state(c, condition, '')
    if (c.constellation('Vodyanitsa') >= 2)
      c.note(
        'Vodyanitsa C2: "Two Voices in Black and White" starts with the Horn of Spring\'s Call attacks (game text; the reference also grants it on the initial Skill hit).'
      )
    if (c.constellation('Vodyanitsa') >= 4 && !c.healthTracked)
      c.note(
        'Vodyanitsa C4: HP is not tracked, so every Song heal is assumed to land on a character at 40% HP or more (Max HP stacks).'
      )
  },
  timingVariant(c, s: State, action, previous) {
    const prev = stillDoing(c, s, previous)
    if (!prev || (action.kind !== 'charged' && action.kind !== 'normal'))
      return undefined
    const code = {
      skill: 'E',
      burst: 'Q',
      normal: 'N',
      charged: 'CA',
      dash: 'D',
      jump: 'J',
      wait: 'W',
      plunge: 'P',
      swap: 'swap',
    }[prev]
    return {
      key: `after${code}`,
      label: action.kind === 'normal' ? 'Normal Attack' : 'Charged Attack',
      mode: `After ${code}`,
    }
  },
  act(c, s: State, action, previous) {
    const r = vodyanitsaAct(c, s, action, stillDoing(c, s, previous))
    s.lastKind = action.kind
    s.lastEnd = c.now + r.frames
    return r
  },
  onSwapOut(_c, s: State) {
    s.lastKind = undefined
    s.dashed = false
  },
  onPartyAction(_c, s: State, actor, action) {
    if (
      actor !== 'Vodyanitsa' ||
      (action.kind !== 'dash' && action.kind !== 'wait')
    )
      s.dashed = false
  },
  onReactionSnapshot(c, s: State, hit) {
    if (!sharedSwirl(hit)) return
    // A Stellar Swirl during Song makes (or refreshes) a Wandering Vortex (181 frames); outside
    // Song the vortex is an ordinary one: no A1, and no A4/C2 Stellar Swirl bonus (dump)
    if (c.now < s.skillEnd) s.wanderingUntil = c.now + 182
    if (c.now < s.wanderingUntil) {
      s.recentSwirlEnd = c.now + 300
      c.buff('Vodyanitsa', ['Vodyanitsa', 'a1Vortex'], 'on', 0, 360, {
        hitlag: 'enemy',
      })
    }
    markBonus(hit, recentVortex(c, s) && pool(c, s, hit) ? 'stellar' : '')
    markC2(c, s, hit)
  },
  onHit(c, s: State, hit) {
    if (hit.path[0].startsWith('_')) return
    if (!sharedSwirl(hit)) markC2(c, s, hit)
    if (sharedSwirl(hit)) {
      if (c.now < s.poolEnd && recentVortex(c, s)) spend(c, s, hit)
      return
    }
    if (pool(c, s, hit)) {
      if (hit.tag === 'directStellarSwirl') {
        // Lead Vocal/Chorus's Stellar Swirl branch needs a Wandering Vortex present or exploded
        // in the last 5 s (dump `_ABILITY_Vodyanitsa_StarSwirl_AlterMark`)
        if (recentVortex(c, s)) {
          markBonus(hit, 'stellar')
          spend(c, s, hit)
        }
      } else if (
        ['normal', 'charged', 'plunge', 'skill', 'burst'].includes(hit.tag) &&
        (hit.element === 'hydro' || hit.element === 'cryo') &&
        c.now >= s.recentSwirlEnd
      ) {
        markBonus(hit, 'elemental')
        spend(c, s, hit)
      }
    }
    if (hit.characterKey === 'Vodyanitsa' && hit.tag === 'skill') {
      // A hit receives the old resistance state; its callback shreds for subsequent hits.
      hit.states = [
        ...(hit.states ?? []),
        {
          owner: 'Vodyanitsa',
          path: ['Vodyanitsa', 'skillHit'],
          value: c.hasBuff('Vodyanitsa', ['Vodyanitsa', 'skillHit'])
            ? 'on'
            : '',
        },
      ]
      c.buff('Vodyanitsa', ['Vodyanitsa', 'skillHit'], 'on', 0, 360, {
        hitlag: 'enemy',
      })
    }
  },
})

/** Her own action whose animation is still running (a walk ends it) */
const stillDoing = (
  c: SimContext,
  s: State,
  previous: RotationAction | undefined
) =>
  c.now - c.late <= s.lastEnd && previous?.kind !== 'wait'
    ? s.lastKind
    : undefined

/** Her actions; `prev`: her own action whose animation is still running (gcsim's current state) */
function vodyanitsaAct(
  c: SimContext,
  s: State,
  action: RotationAction,
  prev: RotationAction['kind'] | undefined
): ActionResult {
  switch (action.kind) {
    case 'skill': {
      // Holding only changes the skill outside combat (Water Imp swimming); in combat it is the
      // ordinary cast, as in the reference (which ignores the hold parameter).
      if (action.hold)
        c.note(
          'Vodyanitsa: the held skill (Water Imp swimming) only exists outside combat; hE is played as E.'
        )
      // C2: Song of Ages Past lasts 9 s longer (the cooldown stays 16 s).
      const song = 960 + (c.constellation('Vodyanitsa') >= 2 ? 540 : 0)
      const id = ++s.skillId
      // its particle: 1, 0.2 s ICD on her clock (kqmsim particleCB), as from each Horn attack
      const particle = (at: SimContext) => {
        if (
          turretReady(s.particles, 'skill', at.characterFrame('Vodyanitsa'), 12)
        )
          turretParticles(at, 0, 1, 'Vodyanitsa')
      }
      // The cast hit and Song of Ages Past start together (dump: one ability's actions)
      c.at(CAST_HIT, (cast) => {
        particle(cast)
        cast.hit(0, {
          path: ['skill', 'skillDmg'],
          tag: 'skill',
          element: 'hydro',
          applies: true,
          icd: 'skill',
          label: 'Rechitativ: Sonorous Dawn',
          // It lands before the new Song of Ages Past (C6's DMG Bonus) starts, as native.
          states: [
            {
              owner: 'Vodyanitsa',
              path: ['Vodyanitsa', 'skillSong'],
              value: cast.now < s.skillEnd ? 'on' : '',
            },
          ],
        })
        // Native resolves the initial hit before refreshing the A4 pools.
        cast.at(0, (at) => {
          s.skillEnd = at.now + song
          s.poolEnd = at.now + 1800
          s.lead = 25
          s.chorus = 10
          state(at, 'skillSong', 'on')
          at.at(song, (end) => {
            if (s.skillId === id) state(end, 'skillSong', '')
          })
        })
      })
      const heal = (at: SimContext) => {
        if (id !== s.skillId || at.now >= s.skillEnd) return
        const cons = at.constellation('Vodyanitsa')
        // C4: below 40% HP the heal is 50% stronger; otherwise Vodyanitsa gains a 6 s Max HP stack.
        const low = cons >= 4 && (at.hpRatio(at.onField) ?? 1) < 0.4
        // Heals are evaluated from the live conditions at their frame (not per-hit states).
        if (low) at.buff('Vodyanitsa', ['Vodyanitsa', 'c4State'], 'below', 0, 1)
        at.hit(0, {
          path: ['_heal', 'skill', 'songHeal'],
          tag: 'other',
          element: 'hydro',
          label: 'Song of Ages Past (Heal)',
        })
        // C1: each heal grants the party ATK equal to 0.8% of her Max HP for 5 s.
        if (cons >= 1)
          at.buff('Vodyanitsa', ['Vodyanitsa', 'c1Heal'], 'on', 0, 300, {
            hitlag: 'recipient',
          })
        if (cons >= 4 && !low) {
          s.c4Stacks = [...s.c4Stacks, at.now + 360].slice(-3)
          syncC4(at, s)
          at.at(360, (end) => syncC4(end, s))
        }
        at.at(88, heal)
      }
      const attack = (at: SimContext) => {
        if (id !== s.skillId || at.now >= s.skillEnd) return
        at.hit(0, {
          path: ['skill', 'hornDmg'],
          tag: 'skill',
          element: 'hydro',
          applies: true,
          icd: 'skill',
          label: "Horn of Spring's Call",
        })
        particle(at)
        // C2: each Horn attack grants "Two Voices in Black and White" for 5 s (after this hit).
        if (at.constellation('Vodyanitsa') >= 2)
          at.at(0, (after) => {
            s.c2End = after.now + 300
          })
        at.at(176, attack)
      }
      c.at(139, heal)
      c.at(CAST_HIT + 190, attack)
      return {
        frames: 59,
        framesInto: {
          normal: 57,
          charged: 57,
          skill: 58,
          burst: 58,
          dash: 57,
          swap: 57,
          wait: CAST_HIT,
          walk: 57,
        },
        cooldown: { key: 'skill', frames: 960, delay: 31 },
      }
    }
    case 'burst':
      c.hit(95, {
        path: ['burst', 'skillDmg'],
        tag: 'burst',
        element: 'hydro',
        applies: true,
        // (2U: the dump's Sink With Thee attack has durability 50)
        durability: 50,
        icd: 'none',
        label: 'Sink With Thee',
        states: [
          {
            owner: 'Vodyanitsa',
            path: ['Vodyanitsa', 'skillSong'],
            value: c.now < s.skillEnd ? 'on' : '',
          },
        ],
      })
      return {
        frames: 102,
        framesInto: {
          normal: 101,
          charged: 99,
          dash: 101,
          jump: 101,
          swap: 99,
          walk: 100,
        },
        cooldown: { key: 'burst', frames: 900 },
      }
    case 'normal':
      return normalAttacks(c, action.count ?? 1, prev)
    case 'charged': {
      const w = chargedWindup(prev)
      c.frameTrace?.windups.push({ at: 0, frames: w })
      c.hit(37 + w + TRAVEL, {
        path: ['charged', 'dmg'],
        tag: 'charged',
        element: 'hydro',
        applies: true,
        icd: 'none',
        label: 'Charged Attack',
      })
      return {
        frames: 60 + w,
        framesInto: {
          charged: 46 + w,
          skill: 41 + w,
          burst: 39 + w,
          dash: 37 + w,
          jump: 37 + w,
          swap: 45 + w,
          walk: 53 + w,
        },
      }
    }
    case 'dash':
      s.dashed = true
      return { frames: 20, framesInto: { jump: 4 } }
    case 'jump':
      return { frames: s.dashed ? 34 : 31, framesInto: { plunge: 4 } }
    default:
      return {
        frames: 0,
        failed: `Vodyanitsa: ${action.text} is not implemented.`,
      }
  }
}

/** Her normal string: an N1 restarting it out of her own action has a windup (gcsim attack.go) */
const normalAttacks = (
  c: SimContext,
  count: number,
  prev: RotationAction['kind'] | undefined
): ActionResult =>
  normalString(
    normals,
    count,
    (i, d) =>
      c.hit(d + TRAVEL, {
        path: ['normal', String(i)],
        tag: 'normal',
        element: 'hydro',
        applies: true,
        icd: 'normal',
        label: `Normal ${i + 1}`,
      }),
    c,
    (hit, i, step) => ({
      ...hit,
      windup: i ? 0 : step ? 9 : n1Windup(prev),
    })
  )
