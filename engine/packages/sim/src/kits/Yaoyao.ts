import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { SimBuffSnapshot, SimContext } from '../types'
import { defineKit } from '../types'
import {
  flatEnergy,
  GCSIM,
  type NormalHit,
  normalString,
  templateJump,
  turretParticles,
  turretReady,
  withHitlag,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/yaoyao, main as of 2026-11-10. */

// N3 is two hits (sheet nodes 2 and 3); its cancels are from the second hit's frame.
const yaoyaoNormals: NormalHit[] = [
  {
    hitmarks: [13],
    hitlag: [8],
    toNormal: 22,
    toCharged: 22,
    toAbil: 13,
    frames: 28,
  },
  {
    hitmarks: [16],
    hitlag: [8],
    toNormal: 22,
    toCharged: 25,
    toAbil: 16,
    frames: 31,
  },
  {
    hitmarks: [12, 31],
    hitlag: [0, 5],
    toNormal: 41,
    toCharged: 37,
    toAbil: 31,
    frames: 51,
  },
  {
    hitmarks: [21],
    hitlag: [9],
    toNormal: 59,
    toCharged: 59,
    toAbil: 21,
    frames: 59,
  },
]

/** The sheet's normal node for string step i (N3's two hits: 2 and 3) */
const normalNode = (i: number, j: number) => (i === 2 ? 2 + j : i === 3 ? 4 : i)

interface YaoyaoState {
  /** Turret particle ICDs (kqmsim's particle callbacks): each one's next ready frame */
  particles: Map<string, number>
  /** The cast that started Moonjade Descent (its Yuegui and A1 work only while it is that one) */
  burstTok?: number
  /** Dash and jump intervals [from, to): A1 throws a radish at a tick in one of them */
  air: [number, number][]
  /** A4: each member's latest radish heal (its regen chain) and its status end, on its clock */
  a4: Partial<Record<CharacterKey, { src: number; until: number }>>
}

/** A radish's explosion radius, and C6's Mega Radish's (kqmsim yuegui.go, cons.go) */
const RADISH_RADIUS = 2
const MEGA_RADISH_RADIUS = 4

/**
 * Where a Yuegui throws (kqmsim yuegui.go:122-134): at the enemy, or at the player when the active
 * member is at 70% HP or less (tracked HP only)
 */
const throwsAtPlayer = (c: SimContext) =>
  c.healthTracked && (c.hpRatio(c.onField) ?? 1) <= 0.7

/**
 * A radish's heal when it explodes within `radius` of the player (kqmsim yuegui.go:87-97): a burst
 * radish heals the party, a skill radish the active member. A4 then regenerates the active member
 * (radish.go:15-19)
 */
function radishHeal(
  c: SimContext,
  s: YaoyaoState,
  burst: boolean,
  atPlayer: boolean
) {
  if (!atPlayer && c.target.distance > RADISH_RADIUS) return
  c.hit(0, {
    characterKey: 'Yaoyao',
    path: ['_heal', burst ? 'burst' : 'skill', burst ? 'radishHeal' : 'heal'],
    tag: 'other',
    element: 'dendro',
    healTargets: burst ? [...c.members] : [c.onField],
    label: 'Radish (Heal)',
  })
  if (
    c.constellation('Yaoyao') >= 1 &&
    turretReady(s.particles, 'c1', c.now, 300)
  )
    c.stamina.restore(15)
  a4Start(c, s)
}

/**
 * A4 (assumed: ascension 4): the active member heals every 1 s of Yaoyao's clock while its 5 s
 * status lasts (its clock); its next radish heal restarts the chain (kqmsim asc.go:63-85)
 */
function a4Start(c: SimContext, s: YaoyaoState) {
  const m = c.onField
  const src = c.now
  s.a4[m] = { src, until: c.characterFrame(m) + 300 }
  const tick = (t: SimContext): void => {
    const a = s.a4[m]
    if (a?.src !== src || t.characterFrame(m) > a.until) return
    t.hit(0, {
      characterKey: 'Yaoyao',
      path: ['_heal', 'passive2', 'heal'],
      tag: 'other',
      element: 'dendro',
      healTargets: [m],
      label: 'Yaoyao A4 (Heal)',
    })
    t.atCharacter('Yaoyao', 60, tick)
  }
  c.atCharacter('Yaoyao', 60, tick)
}

/**
 * Adeptal Legacy lasts 360 frames from the cast (gcsim): the burst's 5 s "Adeptal Legacy Duration"
 * after its ~1 s (63-frame) animation
 */
const BURST_DUR = 360
/** C4: Elemental Mastery for 8.8 s from the cast (gcsim; the text's "for 8s" seemingly counts from
 * the end of the cast) */
const C4_DUR = 528
/** C4's EM: 0.3% of her Max HP at the cast (the game sets it once from her Max HP, as gcsim's c4) */
const C4_SNAPSHOT: SimBuffSnapshot[] = [
  {
    stat: 'eleMas',
    path: ['display', 'constellation4', 'eleMas'],
    level: 'total',
    recipients: ['Yaoyao'],
  },
]

/** Adeptal Legacy is up at this frame (its radishes are burst radishes then) */
const inBurst = (s: YaoyaoState, t: number) =>
  s.burstTok !== undefined && t < s.burstTok + BURST_DUR

/** A Yuegui's radish from a throw: lands 13 frames after the throw */
const throwRadish = (
  c: SimContext,
  path: string[],
  icd: string,
  label: string,
  icdGroup: string,
  snapshotAt?: number
) =>
  c.hit(13, {
    path,
    tag: path[0] === 'burst' ? 'burst' : 'skill',
    element: 'dendro',
    applies: true,
    durability: 25,
    icd,
    icdGroup,
    label,
    ...(snapshotAt === undefined
      ? {}
      : {
          statSnapshots: [
            {
              stat: 'atk' as const,
              path: ['total', 'atk'],
              t: snapshotAt,
              onField: 'Yaoyao' as const,
            },
            {
              stat: 'dendro_dmg_' as const,
              path: ['total', 'dendro_dmg_'],
              t: snapshotAt,
              onField: 'Yaoyao' as const,
            },
            {
              stat: 'eleMas' as const,
              path: ['total', 'eleMas'],
              t: snapshotAt,
              onField: 'Yaoyao' as const,
            },
          ],
        }),
  })

/**
 * C6: the Mega Radish of every 3rd and 6th throw of the summoned Yuegui, 20 frames after it; it
 * heals the active member within its radius, with no A4 (kqmsim cons.go:73-96, radish.go:8)
 */
const megaRadish = (c: SimContext, atPlayer: boolean) => {
  if (c.constellation('Yaoyao') < 6) return
  c.hit(20, {
    path: ['constellation6', 'dmg'],
    tag: 'other',
    element: 'dendro',
    applies: true,
    durability: 25,
    icd: 'none',
    label: 'Mega Radish (C6)',
  })
  if (atPlayer || c.target.distance <= MEGA_RADISH_RADIUS)
    c.at(20, (c2) =>
      c2.hit(0, {
        path: ['_heal', 'constellation6', 'heal'],
        tag: 'other',
        element: 'dendro',
        healTargets: [c2.onField],
        label: 'Mega Radish (C6, Heal)',
      })
    )
}

/**
 * The summoned Yuegui throws every 60 frames from its first think (29 frames after its summon), while
 * it lasts (600 frames from the summon, `end`); `n` is the throw number
 */
const skillThrow =
  (s: YaoyaoState, end: number, n: number, snapshotAt: number) =>
  (c: SimContext): void => {
    if (c.now >= end) return
    const atPlayer = throwsAtPlayer(c)
    const burst = inBurst(s, c.now + 13)
    c.at(13, (c2) => radishHeal(c2, s, burst, atPlayer))
    // under Adeptal Legacy its radishes are the burst's (Elemental Burst DMG), with its stats
    // C2: a radish hit in Adeptal Legacy restores 3 Energy to Yaoyao, once per 0.8 s
    if (
      burst &&
      c.constellation('Yaoyao') >= 2 &&
      turretReady(s.particles, 'c2', c.now + 13, 48)
    )
      flatEnergy(c, 13, 3, 'Yaoyao C2', { owner: 'Yaoyao' })
    if (burst)
      throwRadish(
        c,
        ['burst', 'radish'],
        'yaoyaoRadishBurst',
        'Radish (Moonjade, Yuegui)',
        'YaoyaoRadishBurst',
        snapshotAt
      )
    else
      throwRadish(
        c,
        ['skill', 'dmg'],
        'yaoyaoRadishSkill',
        'Radish (Yuegui)',
        'YaoyaoRadishSkill',
        snapshotAt
      )
    // the Yuegui's particles: 1, 1.5 s ICD on Yaoyao's clock (kqmsim makeParticleCB)
    c.at(13, (c2) => {
      if (turretReady(s.particles, 'yuegui', c2.characterFrame('Yaoyao'), 90))
        turretParticles(c2, 0, 1, 'Yaoyao')
    })
    if (n === 2 || n === 5) megaRadish(c, atPlayer)
    c.at(60, skillThrow(s, end, n + 1, snapshotAt))
  }

/** A jumping Yuegui of Moonjade Descent: throws every 60 frames while the burst lasts */
const jumpThrow =
  (s: YaoyaoState, tok: number) =>
  (c: SimContext): void => {
    if (s.burstTok !== tok || c.now >= tok + BURST_DUR) return
    const atPlayer = throwsAtPlayer(c)
    throwRadish(
      c,
      ['burst', 'radish'],
      'yaoyaoRadishBurst',
      'Radish (Moonjade, Yuegui)',
      'YaoyaoRadishBurst'
    )
    c.at(13, (c2) => radishHeal(c2, s, true, atPlayer))
    c.at(60, jumpThrow(s, tok))
  }

/** A1: every 36 frames while the burst lasts, a radish on an enemy if she is dashing or jumping */
const a1Tick =
  (s: YaoyaoState, tok: number) =>
  (c: SimContext): void => {
    if (s.burstTok !== tok || c.now >= tok + BURST_DUR) return
    if (s.air.some(([a, b]) => a <= c.now && c.now < b))
      c.at(12, (c2) => {
        throwRadish(
          c2,
          ['burst', 'radish'],
          'yaoyaoRadishBurst',
          'Radish (A1, in the air)',
          'YaoyaoRadishBurst'
        )
        // (always thrown at an enemy)
        c2.at(13, (c3) => radishHeal(c3, s, true, false))
      })
    c.at(36, a1Tick(s, tok))
  }

export const kit = defineKit({
  characterKey: 'Yaoyao',
  element: 'dendro',
  source: `${GCSIM}/yaoyao`,
  init: (): YaoyaoState => ({ air: [], a4: {}, particles: new Map() }),
  act(ctx, s: YaoyaoState, action, previous) {
    switch (action.kind) {
      case 'normal':
        return normalString(
          yaoyaoNormals,
          action.count ?? 1,
          (i, d, j) =>
            ctx.hit(d, {
              path: ['normal', `${normalNode(i, j)}`],
              tag: 'normal',
              element: 'physical',
              applies: true,
              icd: 'normal',
              label: `N${i + 1}`,
            }),
          ctx
        )
      case 'charged':
        ctx.hit(24, {
          path: ['charged', 'dmg'],
          tag: 'charged',
          element: 'physical',
          applies: true,
          icd: 'extraAttack',
          icdGroup: 'PoleExtraAttack',
          label: 'Charge',
        })
        return {
          frames: 55,
          framesInto: {
            normal: 49,
            skill: 49,
            burst: 50,
            dash: 24,
            jump: 24,
            swap: 49,
          },
        }
      case 'skill': {
        // Yuegui: summoned 63 frames after the cast; its first throw 92 frames after the cast
        // (a throw every 60 frames until 663). The radish lands on an enemy in reach (assumed),
        // or on the player at 70% HP or less (tracked HP), and heals only within 2 m of the player:
        // at KQM's standard 2.4 m an enemy-bound radish does not heal (as kqmsim).
        ctx.at(92, skillThrow(s, ctx.now + 663, 0, ctx.now + 63))
        // C4: Elemental Mastery for 8 s after the skill (a sheet conditional)
        if (ctx.constellation('Yaoyao') >= 4)
          ctx.buff('Yaoyao', ['Yaoyao', 'c4AfterSkillBurst'], 'on', 0, C4_DUR, {
            hitlag: 'recipient',
            snapshot: C4_SNAPSHOT,
          })
        // (C1's Dendro DMG after a radish heal is not modelled)
        return {
          cooldown: { key: 'skill', frames: 900, delay: 15 },
          frames: 52,
          framesInto: { dash: 49, jump: 48, swap: 50 },
        }
      }
      case 'burst': {
        const tok = ctx.now
        s.burstTok = tok
        // Moonjade Descent's hit at 16 frames
        ctx.hit(16, {
          path: ['burst', 'skillDmg'],
          tag: 'burst',
          element: 'dendro',
          applies: true,
          icd: 'none',
          label: 'Moonjade Descent',
        })
        // three jumping Yuegui, at 104, 162 and 221 frames: each throws 29 frames after it appears
        for (const spawn of [104, 162, 221])
          ctx.at(spawn, (c) => {
            if (s.burstTok === tok) c.at(29, jumpThrow(s, tok))
          })
        // A1 (assumed: ascension 1+): a radish every 36 frames while she is dashing or jumping
        ctx.at(36, a1Tick(s, tok))
        // C4: Elemental Mastery for 8 s after the burst
        if (ctx.constellation('Yaoyao') >= 4)
          ctx.buff('Yaoyao', ['Yaoyao', 'c4AfterSkillBurst'], 'on', 0, C4_DUR, {
            hitlag: 'recipient',
            snapshot: C4_SNAPSHOT,
          })
        // (the hit's 1.2-frame halt pauses her)
        ctx.hit(16, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: 2,
          label: 'Yaoyao burst hitlag',
        })
        return withHitlag(
          {
            cooldown: { key: 'burst', frames: 1200 },
            frames: 63,
            framesInto: { normal: 58, skill: 57, dash: 58, jump: 57, swap: 56 },
          },
          { hitmarks: [16], hitlag: [2] }
        )
      }
      case 'plunge':
        // gcsim has no plunge for Yaoyao
        ctx.note(
          'Yaoyao: the plunge is not in gcsim (not modelled: no damage, default frames).'
        )
        return { frames: 30 }
      case 'dash':
        // Loli body: a 21-frame dash, which can jump after 4 frames
        s.air.push([ctx.now, ctx.now + 21])
        return { frames: 21, framesInto: { jump: 4 } }
      case 'jump': {
        // the template's jump (Loli body): longer right after a dash
        const jump = templateJump('loli', 'polearm', previous, ctx)
        s.air.push([ctx.now, ctx.now + jump.frames])
        return jump
      }
      default:
        return { frames: 30 }
    }
  },
  onSwapOut(_ctx, s: YaoyaoState) {
    // leaving the field ends Moonjade Descent (and its Yuegui)
    s.burstTok = undefined
  },
})
