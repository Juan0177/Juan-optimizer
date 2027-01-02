import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { betaKits, partyHasAccord } from '../enlightened'
import type { SimContext } from '../types'
import { defineKit } from '../types'
import {
  enemyHitlag,
  GCSIM,
  type NormalHit,
  normalString,
  rotationBuffsOf,
  shieldMarker,
  templateJump,
  turretParticles,
  turretReady,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/zhongli, main as of 2026-11-10. */

/*
 * Assumptions: A1 (Fortify) and A4 (the Max HP bonuses) are unlocked (the sim has no ascension, and
 * Fortify only changes the shield); a stele resonates with the party's other Geo constructs,
 * Moondrifts included (all taken to stand within 8 m of it), not with Zhongli's other steles
 * (gcsim; KQM evidence), and its ticks use the snapshot of the latest stele; the Jade Shield lasts its full 20 s (it is never
 * broken). Not modelled: the shield's healing (C6, needs incoming damage) and plunges (gcsim has
 * none).
 */

const zhongliNormals: NormalHit[] = [
  {
    hitmarks: [11],
    hitlag: [5],
    toNormal: 18,
    toCharged: 30,
    toAbil: 11,
    frames: 30,
  },
  {
    hitmarks: [9],
    hitlag: [5],
    toNormal: 13,
    toCharged: 30,
    toAbil: 9,
    frames: 30,
  },
  {
    hitmarks: [8],
    hitlag: [5],
    toNormal: 19,
    toCharged: 28,
    toAbil: 8,
    frames: 28,
  },
  {
    hitmarks: [16],
    hitlag: [5],
    toNormal: 34,
    toCharged: 33,
    toAbil: 16,
    frames: 34,
  },
  {
    hitmarks: [11, 18, 23, 29],
    toNormal: 27,
    toCharged: 31,
    toAbil: 5,
    into: { swap: 4 },
    frames: 31,
  },
  {
    hitmarks: [29],
    hitlag: [5],
    toNormal: 54,
    toCharged: 54,
    toAbil: 29,
    frames: 54,
  },
]

/** A Stone Stele stands for 1860 frames (31 s), and ticks every 120 frames */
const STELE_FRAMES = 1860
/** The Jade Shield, a party shield, lasts 1200 frames (20 s) */
const JADE_SHIELD = 1200
/**
 * The Jade Shield shreds every 18 frames while it stands, 60 frames each (gcsim): the enemy's hitlag
 * prolongs the last one only
 */
const LAST_SHRED = 1188
const SHRED_FRAMES = 60

/** The shred of a Jade Shield that comes `shield` frames from now, on from `from` */
function jadeShred(ctx: SimContext, from: number, shield: number) {
  const last = shield + LAST_SHRED
  ctx.buff('Zhongli', ['Zhongli', 'skill'], 'on', from, last - from)
  ctx.buff('Zhongli', ['Zhongli', 'skill'], 'on', last, SHRED_FRAMES, {
    hitlag: 'enemy',
  })
}

interface ZhongliState {
  /** Turret particle ICDs (kqmsim's particle callbacks): each one's next ready frame */
  particles: Map<string, number>
  /** Stone Steles (the ones standing are those not yet expired or replaced) */
  steles: { id: number; expiry: number }[]
  /** Steles placed so far: the next one's id */
  placed: number
  /** The latest stele's snapshot: every stele's ticks use it (gcsim's steleSnapshot) */
  snap?: { t: number; onField: CharacterKey }
  /** Accord: Empyrean Resonance's 1.8 s cooldown ends, for each active character */
  empyreanReady: Map<CharacterKey, number>
  /** Enlightened C6 (Accord): who holds Splendorous Heavens, and the frame it can be gained again */
  splendorous: Set<CharacterKey>
  splendorousReady: number
}

/**
 * Enlightenment: Empyrean (game files 7.3.52; no reference sim yet). With Accord the
 * active character near a stele has Lithic Unity, taken as always (every stele is near): a stele's
 * resonance (its tick) plays Empyrean Resonance 0.1 s later, at most once every 1.8 s for each
 * active character, and its hits lower every RES for 6 s. Planet Befall leaves a stele where it
 * lands, which counts towards the most he can have, as the Skill's; at C2 it leaves two, and all
 * his others go
 */
const EMPYREAN_DELAY = 6
const EMPYREAN_CD = 108
const EMPYREAN_SHRED = 360
/** Planet Befall's hit; C2 and C6 count from 60% of its state (game files), before that hit */
const BURST_HIT = 101
const BURST_UNITY = 73
/** Enlightened C6: Splendorous Heavens, gained on a resonance once every 3.8 s */
const SPLENDOROUS_CD = 228
const SPEAR_DELAY = 27

const accord = (ctx: SimContext) => betaKits && partyHasAccord(ctx.members)

/** A stele's resonance, with Accord: Empyrean Resonance and (C6) Splendorous Heavens */
function empyrean(c: SimContext, s: ZhongliState) {
  if (!accord(c)) return
  const active = c.onField
  const cons = c.constellation('Zhongli')
  if (c.now >= (s.empyreanReady.get(active) ?? 0)) {
    s.empyreanReady.set(active, c.now + EMPYREAN_CD)
    c.at(EMPYREAN_DELAY, (c2) => {
      // C1: 139% while two steles reach the character (both taken as near)
      const two =
        cons >= 1 && s.steles.filter((x) => x.expiry > c2.now).length >= 2
      c2.hit(0, {
        characterKey: 'Zhongli',
        path: ['lockedPassive', 'empyreanDmg'],
        tag: 'skill',
        element: 'geo',
        icd: 'none',
        blunt: true,
        poiseDamage: 30,
        label: 'Empyrean Resonance',
        ...(two && {
          states: [
            {
              owner: 'Zhongli' as const,
              path: ['Zhongli', 'c1TwoSteles'],
              value: 'on',
            },
          ],
        }),
      })
      c2.buff('Zhongli', ['Zhongli', 'empyreanHit'], 'on', 0, EMPYREAN_SHRED, {
        hitlag: 'enemy',
      })
    })
  }
  // (its cooldown starts only as it is gained: not while the active character still holds it)
  if (cons >= 6 && c.now >= s.splendorousReady && !s.splendorous.has(active)) {
    s.splendorousReady = c.now + SPLENDOROUS_CD
    // (after the tick's own hits)
    c.at(0, () => s.splendorous.add(active))
  }
}

/** The offensive stats a gcsim snapshot fixes, as of `snap` */
const snapshotStats = (snap: { t: number; onField: CharacterKey }) =>
  (
    [
      'atk',
      'hp',
      'critRate_',
      'critDMG_',
      'all_dmg_',
      'geo_dmg_',
      'skill_dmg_',
    ] as const
  ).map((stat) => ({ stat, path: ['total', stat], ...snap }))

/**
 * A Stone Stele appears: its initial hit now, and its ticks every 120 frames while it stands. `max`:
 * the most standing with it, the newest replaced; `'alone'`: all the others go
 */
function newStele(ctx: SimContext, s: ZhongliState, max: number | 'alone') {
  const now = ctx.now
  const standing = s.steles.filter((x) => x.expiry > now)
  // at the maximum, the newest is replaced (gcsim's construct refresh replaces the last one of
  // its type)
  const full = max !== 'alone' && standing.length >= max
  const kept =
    max === 'alone' ? [] : full ? standing.slice(0, max - 1) : standing
  const id = s.placed++
  s.steles = [...kept, { id, expiry: now + STELE_FRAMES }]
  ctx.construct(STELE_FRAMES, {
    kind: 'ZhongliStele',
    replace: max === 'alone' ? 'all' : full,
  })
  // (game files: a stele's first hit comes before the Lithic Unity it gives)
  if (accord(ctx))
    ctx.buff('Zhongli', ['Zhongli', 'lithicUnity'], 'on', 1, STELE_FRAMES)
  s.snap = { t: now, onField: ctx.onField }
  ctx.hit(0, {
    characterKey: 'Zhongli',
    path: ['skill', 'stele'],
    tag: 'skill',
    element: 'geo',
    applies: true,
    durability: 50,
    icd: 'skill',
    blunt: true,
    poiseDamage: 200,
    label: 'Stone Stele',
  })
  steleParticles(ctx, s)
  ctx.at(120, steleTick(s, id))
}

/**
 * A stele's particles from its hit now: a 50% chance of 1, with Accord always 1 (game files), 1.5 s
 * ICD on Zhongli's clock (kqmsim particleCB, one per resonance)
 */
function steleParticles(ctx: SimContext, s: ZhongliState) {
  if (turretReady(s.particles, 'stele', ctx.characterFrame('Zhongli'), 90))
    turretParticles(ctx, 0, accord(ctx) ? 1 : 0.5, 'Zhongli')
}

/** A stele's tick: its own hit, and one resonance hit per other Geo construct of the party */
function steleTick(s: ZhongliState, id: number): (c: SimContext) => void {
  return (c) => {
    const me = s.steles.find((x) => x.id === id)
    if (!me || c.now >= me.expiry) return
    const own = s.steles.filter((x) => x.expiry > c.now).length
    // the party's other Geo constructs, Lunar-Crystallize's Moondrifts among them (gcsim registers
    // them as constructs, GeoConstructLunarCrystallize: a stele resonates with each)
    const others = Math.max(0, c.constructs + c.moondrifts - own)
    for (let k = 0; k <= others; k++)
      c.hit(0, {
        characterKey: 'Zhongli',
        path: ['skill', 'resonance'],
        tag: 'skill',
        element: 'geo',
        applies: true,
        icd: 'skill',
        blunt: true,
        label: k === 0 ? 'Stone Stele (tick)' : 'Stone Stele (resonance)',
        ...(s.snap ? { statSnapshots: snapshotStats(s.snap) } : {}),
      })
    empyrean(c, s)
    steleParticles(c, s)
    c.at(120, steleTick(s, id))
  }
}

export const kit = defineKit({
  characterKey: 'Zhongli',
  element: 'geo',
  source: `${GCSIM}/zhongli`,
  simOnlyBuffs: rotationBuffsOf(
    'Zhongli',
    {},
    { empyreanHit: 0, c1TwoSteles: 1, lithicUnity: 2 }
  ),
  init: (): ZhongliState => ({
    steles: [],
    placed: 0,
    particles: new Map(),
    empyreanReady: new Map(),
    splendorous: new Set(),
    splendorousReady: -1,
  }),
  // Enlightened C6 (Accord): Splendorous Heavens stays with its holder until their next hit, off the
  // field too (Zhongli's steles count), which calls a stone spear: 59% of Zhongli's Max HP, AoE Geo
  onHit(ctx, s: ZhongliState, hit) {
    if (
      !s.splendorous.has(hit.characterKey) ||
      hit.path[0].startsWith('_') ||
      hit.path[0] === 'reaction' ||
      hit.tag === 'other'
    )
      return
    s.splendorous.delete(hit.characterKey)
    ctx.hit(SPEAR_DELAY, {
      characterKey: 'Zhongli',
      path: ['constellation6', 'spearDmg'],
      tag: 'other',
      element: 'geo',
      icd: 'none',
      poiseDamage: 75,
      label: 'Splendorous Heavens (C6)',
    })
  },
  act(ctx, s: ZhongliState, action, previous) {
    const c = ctx.constellation('Zhongli')
    const maxStele = c >= 1 ? 2 : 1
    switch (action.kind) {
      case 'normal':
        return normalString(
          zhongliNormals,
          action.count ?? 1,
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
      case 'charged':
        ctx.hit(4, {
          path: ['charged', 'dmg'],
          tag: 'charged',
          element: 'physical',
          applies: true,
          icd: 'extra',
          icdGroup: 'PoleExtraAttack',
          label: 'Charged Attack',
        })
        enemyHitlag(ctx, 4, 8)
        return {
          frames: 47,
          framesInto: { skill: 33, burst: 33, dash: 4, jump: 4, swap: 31 },
        }
      case 'skill':
        if (action.hold) {
          // Stone Stele (Hold): Geo DMG at 48 frames, a stele (if there is room, before his
          // Enlightenment) and the Jade Shield
          ctx.hit(48, {
            path: ['skill', 'holdDMG'],
            tag: 'skill',
            element: 'geo',
            applies: true,
            icd: 'skill',
            blunt: true,
            poiseDamage: 142.9,
            // (gcsim: stats at the cast)
            snapshotDelay: 0,
            label: 'Stone Stele (Hold)',
          })
          if (
            betaKits ||
            s.steles.filter((x) => x.expiry > ctx.now + 48).length < maxStele
          )
            ctx.at(48, (c2) => newStele(c2, s, maxStele))
          // (kqmsim queues the hold hit and the stele before the shield: neither is shredded)
          jadeShred(ctx, 49, 48)
          shieldMarker(ctx, 48, JADE_SHIELD, 'Jade Shield')
          return {
            cooldown: { key: 'skill', frames: 720, delay: 47 },
            frames: 96,
            framesInto: { dash: 55, jump: 55 },
          }
        }
        // Dominus Lapidis (press): a stele 24 frames in, with its initial hit
        ctx.at(24, (c2) => newStele(c2, s, maxStele))
        return {
          cooldown: { key: 'skill', frames: 240, delay: 22 },
          frames: 38,
          framesInto: { normal: 37, dash: 23, jump: 23, swap: 37 },
        }
      case 'burst':
        // Enlightened C4: his Max HP +50% for 15 s after the Burst
        if (betaKits && c >= 4)
          ctx.buff('Zhongli', ['Zhongli', 'c4AfterBurst'], 'on', 0, 900, {
            hitlag: 'recipient',
          })
        // Planet Befall: Geo DMG at 101 frames (Durability 100); C2: a Jade Shield "when it
        // descends" (game files; kqmsim grants it at the cast)
        ctx.hit(BURST_HIT, {
          path: ['burst', 'dmg'],
          tag: 'burst',
          element: 'geo',
          applies: true,
          durability: 100,
          icd: 'none',
          blunt: true,
          poiseDamage: 500,
          label: 'Planet Befall',
        })
        if (accord(ctx)) {
          ctx.at(BURST_HIT, (c2) =>
            newStele(c2, s, c >= 2 ? 'alone' : maxStele)
          )
          if (c >= 2) {
            ctx.at(BURST_HIT, (c2) => newStele(c2, s, maxStele))
            // (up to the Lithic Unity of the steles it leaves)
            ctx.buff(
              'Zhongli',
              ['Zhongli', 'lithicUnity'],
              'on',
              BURST_UNITY,
              BURST_HIT + 1 - BURST_UNITY
            )
          }
        }
        if (c >= 2) {
          // (game files: Debuff_On_GeoOrder shreds every 0.3 s from the cast until the shield's own)
          jadeShred(ctx, 0, BURST_HIT)
          shieldMarker(ctx, BURST_HIT, JADE_SHIELD, 'Jade Shield (C2)')
        }
        return {
          cooldown: { key: 'burst', frames: 720 },
          frames: 139,
          framesInto: { dash: 123, jump: 123, swap: 138 },
        }
      case 'dash':
        // template dash (Male body)
        return { frames: 19, framesInto: { jump: 3 } }
      case 'jump':
        // template jump (Male body): 37 frames after a dash, else 28
        return templateJump('male', 'polearm', previous, ctx)
      case 'plunge':
        ctx.note('Zhongli: plunging attacks are not in gcsim; not modelled')
        return { frames: 30 }
      default:
        return { frames: 30 }
    }
  },
})
