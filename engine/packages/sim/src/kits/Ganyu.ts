import { betaKits, partyHasAccord } from '../enlightened'
import { annulusHitChance } from '../geometry'
import { defineKit, type SimContext, type SimSnapshot } from '../types'

import {
  flatEnergy,
  GCSIM,
  type NormalHit,
  normalString,
  renewedBuff,
  rotationBuffsOf,
  statsOf,
  templateJump,
  turretParticles,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/ganyu, main as of 2026-11-10. */
/* 7.4 Enlightened kit (game files 7.3.51; no reference sim yet): giant shards, Ice Lotus and
 * Sagefrost Codex blooms, Discernment, C1/C6 Accord. */

/** A normal attack's arrow travels 10f (gcsim's default `travel`) before it hits */
const TRAVEL = 10

/**
 * One hit per normal (N1..N6). The cancels are gcsim's: into a normal attack after the whole
 * animation, into the aimed shot (its `charged` kind) and skill/burst/dash/jump/swap at the hitmark.
 */
const ganyuNormals: NormalHit[] = [
  {
    hitmarks: [13 + TRAVEL],
    toNormal: 19,
    toCharged: 13,
    toAbil: 13,
    frames: 19,
  },
  {
    hitmarks: [14 + TRAVEL],
    toNormal: 27,
    toCharged: 14,
    toAbil: 14,
    frames: 27,
  },
  {
    hitmarks: [20 + TRAVEL],
    toNormal: 38,
    toCharged: 20,
    toAbil: 20,
    frames: 38,
  },
  {
    hitmarks: [26 + TRAVEL],
    toNormal: 37,
    toCharged: 26,
    toAbil: 26,
    frames: 37,
  },
  {
    hitmarks: [21 + TRAVEL],
    toNormal: 28,
    toCharged: 21,
    toAbil: 21,
    frames: 28,
  },
  {
    hitmarks: [22 + TRAVEL],
    toNormal: 59,
    toCharged: 22,
    toAbil: 22,
    frames: 59,
  },
]

interface GanyuState {
  burstMarkedUntil: number
  collateralCredit: number
  /** A1: a Frostflake Arrow fired before this frame gives the next ones +20% CRIT */
  a1Until: number
  /** C6: the next Fully-Charged Aimed Shot skips its charge, until this frame */
  c6Until: number
  /** Enlightened Accord, 1 Cryo character: Ice Lotuses a Frostflake Arrow can consume */
  lotuses: { end: number; done: boolean }[]
  /** Enlightened Accord, 2+ Cryo characters: Sagefrost Codex stacks */
  codex: number
}

/**
 * Enlightened, 1 Cryo character: giant ice shards, one 3 s after the Sacred Cryo Pearl appears and
 * then every 4.5 s (the Pearl is gone before a fourth)
 */
const GIANT_SHARDS = [180, 450, 720]
/** The Sagefrost Codex's bloom follows the arrow's own */
const CODEX_DELAY = 18

/** An Ice Lotus explodes, with the stats of its cast */
const lotusExplosion = (ctx: SimContext, delay: number, cast: SimSnapshot) => {
  if (!betaKits) turretParticles(ctx, delay, 2)
  ctx.hit(delay, {
    path: ['skill', 'dmg'],
    tag: 'skill',
    element: 'cryo',
    applies: true,
    icd: 'none',
    label: 'Ice Lotus explosion',
    ...statsOf(cast),
  })
}

export const kit = defineKit({
  characterKey: 'Ganyu',
  element: 'cryo',
  source: `${GCSIM}/ganyu`,
  // C2: Trail of the Qilin gains 1 additional charge; Enlightened Accord: 1 more
  charges: (cons, members) => ({
    skill: (cons >= 2 ? 2 : 1) + (members && partyHasAccord(members) ? 1 : 0),
  }),
  simOnlyBuffs: rotationBuffsOf(
    'Ganyu',
    { A1: 0, C1: 1, ...(betaKits && { burstRamp: 0 }) },
    { c2Discernment: 2, c6Crit: 6 }
  ),
  chargeLetGo: (s: GanyuState, _action, at) => (s.c6Until > at ? 20 : 103),
  init: (): GanyuState => ({
    burstMarkedUntil: -1,
    collateralCredit: 0,
    a1Until: -1,
    c6Until: -1,
    lotuses: [],
    codex: 0,
  }),
  // C6: the Frostflake Arrow after Celestial Shower needs no charging (frames of its own)
  variant(ctx, s: GanyuState, action) {
    return action.kind === 'charged' && s.c6Until > ctx.now
      ? { key: 'c6', label: 'Frostflake Arrow (C6, no charging)' }
      : undefined
  },
  act(ctx, s: GanyuState, action, previous) {
    const c = ctx.constellation('Ganyu')
    switch (action.kind) {
      case 'normal':
        return normalString(
          ganyuNormals,
          action.count ?? 1,
          (i, d) =>
            ctx.hit(d, {
              path: ['normal', `${i}`],
              tag: 'normal',
              element: 'physical',
              applies: true,
              label: `N${i + 1}`,
            }),
          ctx
        )
      case 'charged': {
        // The Fully-Charged Aimed Shot (gcsim's default hold: Frostflake Arrow + Bloom). The
        // arrow's hitmark is 103f, its damage 10f later; the bloom 18f after the arrow.
        // (The Lv1 and the unaimed shot have their own sheet nodes: a charged attack is the Lv2.)
        // C6: within 30 s after Ice Lotus, the charge is skipped (83f).
        const skip = s.c6Until > ctx.now ? 83 : 0
        s.c6Until = -1
        const accord = partyHasAccord(ctx.members)
        const oneCryo = ctx.partyCount('cryo') === 1
        // C6 Accord: +60% CRIT DMG on the uncharged arrow and its bloom
        const c6States =
          accord && skip && c >= 6
            ? [
                {
                  owner: 'Ganyu' as const,
                  path: ['Ganyu', 'c6Crit'],
                  value: 'on',
                },
              ]
            : undefined
        // Accord, 1 Cryo: firing near an Ice Lotus consumes it for a 300% bloom. The consumed
        // Lotus vanishes without exploding (game files: Ganyu_P3_Shoot_1IceAvatarHasSelected, the
        // Lotus's onKill skips its EndBoom)
        const lotus =
          accord && oneCryo
            ? s.lotuses.find((l) => !l.done && l.end > ctx.now + 103 - skip)
            : undefined
        if (lotus) lotus.done = true
        // Accord, 2+ Cryo: a Sagefrost Codex stack adds a 200% bloom after the arrow's
        const codex = accord && !oneCryo && s.codex > 0
        if (codex) s.codex--
        const snap = ctx.now + 103 - skip
        // A1: an arrow fired within 5 s of an earlier one gets +20% CRIT (the first does not)
        if (snap < s.a1Until)
          ctx.buff(
            'Ganyu',
            ['Ganyu', 'A1'],
            'on',
            103 - skip,
            29 + (codex ? CODEX_DELAY : 0)
          )
        s.a1Until = snap + 5 * 60
        // C1: 2 Energy as the arrow (or its Bloom) hits
        if (ctx.constellation('Ganyu') >= 1)
          flatEnergy(ctx, (action.ground ? 131 : 113) - skip, 2, 'Ganyu C1')
        // (CA[ground]: the arrow lands by the opponent, so only its bloom hits)
        if (!action.ground)
          ctx.hit(113 - skip, {
            path: ['charged', 'frostflake'],
            tag: 'charged',
            element: 'cryo',
            applies: true,
            icd: 'none',
            travel: 10,
            label: 'Frostflake Arrow',
            snapshotDelay: 103 - skip,
            ...(action.weakspot && { weakspot: true }),
            ...(c6States && { states: c6States }),
          })
        ctx.hit(131 - skip, {
          path: lotus
            ? ['lockedPassive', 'lotusBloom']
            : ['charged', 'frostflakeBloom'],
          tag: 'charged',
          element: 'cryo',
          applies: true,
          icd: 'none',
          // (kqmsim aimed.go: the bloom lands 18 f after the arrow's 10 f of travel)
          travel: 28,
          label: lotus
            ? 'Frostflake Arrow Bloom (Ice Lotus)'
            : 'Frostflake Arrow Bloom',
          snapshotDelay: 103 - skip,
          ...(c6States && { states: c6States }),
        })
        if (codex)
          ctx.hit(131 - skip + CODEX_DELAY, {
            path: ['lockedPassive', 'codexBloom'],
            tag: 'charged',
            element: 'cryo',
            applies: true,
            icd: 'none',
            travel: 28 + CODEX_DELAY,
            label: 'Sagefrost Codex Bloom',
            snapshotDelay: 103 - skip,
            ...(c6States && { states: c6States }),
          })
        // (C1's Cryo RES shred follows each arrow and bloom hit: see onHit)
        return {
          frames: 113 - skip,
          framesInto: { dash: 103 - skip, jump: 103 - skip },
        }
      }
      case 'skill': {
        const accord = partyHasAccord(ctx.members)
        // C2 Accord: Discernment, ATK +50% for 10 s
        if (accord && c >= 2)
          ctx.buff('Ganyu', ['Ganyu', 'c2Discernment'], 'on', 0, 600, {
            hitlag: 'recipient',
          })
        const cast = ctx.snapshot()
        // Ice Lotus: the flower at 13f, its explosion at 373f, 2 particles each (game files'
        // IceBreaker_Dummy and _Dummy_EndBoom drops, kqmsim's particle callbacks). Enlightened: all
        // 4 at the flower's hit
        ctx.hit(13, {
          path: ['skill', 'dmg'],
          tag: 'skill',
          element: 'cryo',
          applies: true,
          icd: 'none',
          label: 'Ice Lotus',
          ...statsOf(cast),
        })
        turretParticles(ctx, 13, betaKits ? 4 : 2)
        if (accord && ctx.partyCount('cryo') === 1) {
          const lotus = { end: ctx.now + 373, done: false }
          s.lotuses = [...s.lotuses.filter((l) => l.end > ctx.now), lotus]
          ctx.at(373, (at) => {
            if (lotus.done) return
            lotus.done = true
            lotusExplosion(at, 0, cast)
          })
        } else lotusExplosion(ctx, 373, cast)
        if (accord && ctx.partyCount('cryo') >= 2)
          s.codex = Math.min(s.codex + 1, c >= 2 ? 3 : 2)
        if (c >= 6) s.c6Until = ctx.now + 30 * 60
        return {
          cooldown: { key: 'skill', frames: 10 * 60, delay: 10 },
          frames: 28,
          framesInto: { swap: 27 },
        }
      }
      case 'burst': {
        // Native targets this enemy at most once every 1.45 s. Other shards land uniformly
        // in the field's annulus; deterministic probability preserves real aura applications.
        const cast = statsOf(ctx.snapshot())
        const giant = betaKits && ctx.partyCount('cryo') === 1
        if (giant)
          for (const fall of GIANT_SHARDS)
            ctx.at(122 + fall, (at) =>
              at.hit(8, {
                path: ['burst', 'giantDmg'],
                tag: 'burst',
                element: 'cryo',
                applies: true,
                icd: 'burst',
                label: 'Celestial Shower (giant shard)',
                ...cast,
              })
            )
        for (let i = 0; i < 900 && !giant; i += 18)
          ctx.at(122 + i, (at) => {
            const targeted = at.enemyFrame() > s.burstMarkedUntil
            if (targeted) s.burstMarkedUntil = at.enemyFrame() + 87
            else
              s.collateralCredit += annulusHitChance(
                0.5,
                9.5,
                at.target.radius + 2.5,
                at.target.distance
              )
            const collateral = !targeted && s.collateralCredit >= 1
            if (collateral) s.collateralCredit--
            if (targeted || collateral)
              at.hit(8, {
                path: ['burst', 'dmg'],
                tag: 'burst',
                element: 'cryo',
                applies: true,
                icd: 'burst',
                label: 'Celestial Shower',
                ...cast,
              })
          })
        if (giant)
          ctx.note(
            'Ganyu: Enlightened giant ice shards fall 3, 7.5 and 12 s into the Burst, each on the target.'
          )
        else
          ctx.note(
            'Ganyu: single-target burst collateral accumulates the native annulus hit probability. Random multi-target shards are not validated.'
          )
        // Enlightened, 2+ Cryo: the shards' DMG goes up every 3 s of the field
        if (betaKits && ctx.partyCount('cryo') >= 2)
          for (let k = 1; k <= 4; k++) {
            const start = 122 + 180 * k
            const end = k < 4 ? start + 180 : 122 + 900 + 8 + 1
            ctx.buff(
              'Ganyu',
              ['Ganyu', 'burstRamp'],
              `${k}`,
              start,
              end - start
            )
          }
        // C1 Enlightened: blooms deal +60% DMG to enemies in the field
        if (betaKits && c >= 1)
          ctx.buff('Ganyu', ['Ganyu', 'c1Field'], 'on', 122, 900)
        // A4: the active member in the area gets +20% Cryo DMG, refreshed by each tick (60f)
        renewedBuff(
          ctx,
          'Ganyu',
          ['Ganyu', 'A4'],
          'on',
          [122, 122 + 882],
          60,
          'recipient'
        )
        // C4: the enemies' stacks (+5% DMG each, up to 5) go up every 3 s, and last 3 s after the
        // last tick
        if (c >= 4)
          for (let k = 1; k <= 5; k++) {
            const start = 122 + 180 * (k - 1)
            const end = k < 5 ? 122 + 180 * k : 122 + 882 + 180
            ctx.buff('Ganyu', ['Ganyu', 'C4'], `${k}`, start, end - start)
          }
        return {
          cooldown: { key: 'burst', frames: 15 * 60 },
          frames: 125,
          framesInto: {
            normal: 124,
            charged: 124,
            skill: 124,
            swap: 122,
          },
        }
      }
      case 'dash':
        // Girl body: 20f, and 4f into a jump
        return { frames: 20, framesInto: { jump: 4 } }
      case 'jump':
        // Girl body: 34f after a dash, 31f otherwise
        return templateJump('girl', 'bow', previous, ctx)
      case 'plunge':
        // gcsim has no plunging attack for Ganyu
        ctx.note('Ganyu: plunging attacks are not modelled (gcsim has none).')
        return { frames: 30 }
      default:
        return { frames: 30 }
    }
  },
  onHit(ctx, _s: GanyuState, hit) {
    // C1: a Frostflake Arrow or its Bloom lowers the enemy's Cryo RES by 15% for 6 s upon hit (the
    // game text; gcsim's 300 frames are 5 s), from after the hit that applies it. The Ice Lotus's
    // 300% bloom is the arrow's Bloom too (the only hit of a CA[ground] that consumes a Lotus)
    if (
      hit.characterKey !== 'Ganyu' ||
      (hit.path[0] !== 'charged' &&
        hit.path.join('.') !== 'lockedPassive.lotusBloom') ||
      ctx.constellation('Ganyu') < 1
    )
      return
    hit.states = [
      ...(hit.states ?? []),
      {
        owner: 'Ganyu',
        path: ['Ganyu', 'C1'],
        value: ctx.hasBuff('Ganyu', ['Ganyu', 'C1']) ? 'on' : '',
      },
    ]
    ctx.buff('Ganyu', ['Ganyu', 'C1'], 'on', 0, 360, { hitlag: 'enemy' })
  },
})
