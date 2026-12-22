import { betaKits, partyHasAccord } from '../enlightened'
import type { HitElement, SimContext } from '../types'
import { defineKit } from '../types'
import {
  GCSIM,
  type NormalHit,
  normalString,
  particleMarker,
  templateJump,
  turretParticles,
  withHitlag,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/keqing, main as of 2026-11-10. */

const keqingNormals: NormalHit[] = [
  {
    hitmarks: [10],
    hitlag: [6],
    // (gcsim: N1 into a charged attack counts world time)
    normalizedInto: ['charged'],
    toNormal: 15,
    toCharged: 19,
    toAbil: 10,
    frames: 19,
  },
  {
    hitmarks: [10],
    hitlag: [6],
    toNormal: 16,
    toCharged: 24,
    toAbil: 10,
    frames: 24,
  },
  {
    hitmarks: [14],
    hitlag: [8],
    toNormal: 27,
    toCharged: 36,
    toAbil: 14,
    frames: 36,
  },
  {
    hitmarks: [11, 21],
    hitlag: [0, 6],
    toNormal: 31,
    toCharged: 58,
    toAbil: 21,
    frames: 58,
  },
  { hitmarks: [22], toNormal: 66, toCharged: 66, toAbil: 22, frames: 66 },
]

/** C6's Electro stacks: one per source, each 8 s from its last use */
type C6Source = 'attack' | 'charge' | 'skill' | 'burst'

interface KeqingState {
  /** The Lightning Stiletto is up (until `stilettoEnd`): the next E is a recast */
  stiletto: boolean
  stilettoEnd: number
  /** A1: the weapon's Electro infusion runs until this frame of her clock (hitlag extends it) */
  infuseEnd: number
  /** C6: each source's stack runs until this frame of her clock (hitlag extends it) */
  c6Until: Record<C6Source, number>
  /** C2: each drop that may be the latest (its chance) and its cooldown's last frame on her clock */
  c2Drops: { chance: number; until: number }[]
  /** Enlightened: the enemy's Thunderbrand lasts until this frame */
  thunderbrandUntil: number
}

/**
 * Enlightenment: Jademorn and the Enlightened constellations (game files; no reference sim yet).
 * Thunderbrand lasts 10 s on the enemy: with Accord the Lightning Stiletto's hit applies it, and
 * Starward Sword's final strike (C2: its first strike too) spends a Sublime Starslash on a
 * Thunderbranded enemy (keeping the Thunderbrand), else applies it; with Accord a Charged Attack's
 * first hit dispels it for a Sublime Starslash. Each Sublime Starslash lands on the triggering
 * hit's frame and has an ICD of its own. C1: +15% Electro DMG for 10 s on applying it; C4: an
 * off-field member's hit on it gives the sheet's 10 s window.
 */
const THUNDERBRAND = 600
const accord = (ctx: SimContext) => betaKits && partyHasAccord(ctx.members)
const thunderbranded = (ctx: SimContext, s: KeqingState) =>
  ctx.now < s.thunderbrandUntil

function applyThunderbrand(ctx: SimContext, s: KeqingState) {
  s.thunderbrandUntil = ctx.now + THUNDERBRAND
  if (ctx.constellation('Keqing') >= 1)
    ctx.buff('Keqing', ['Keqing', 'c1Thunderbrand'], 'on', 0, THUNDERBRAND)
}

function starslash(ctx: SimContext) {
  ctx.hit(0, {
    characterKey: 'Keqing',
    path: ['lockedPassive', 'starslashDmg'],
    tag: 'skill',
    element: 'electro',
    applies: true,
    icd: 'KeqingMarkExplode',
    label: 'Sublime Starslash',
  })
}

/** A Starward Sword strike: a Sublime Starslash on a Thunderbranded enemy, else it applies one */
function burstStrike(ctx: SimContext, s: KeqingState) {
  if (thunderbranded(ctx, s)) starslash(ctx)
  else applyThunderbrand(ctx, s)
}

/** Normal, charged and plunging attacks are Electro while the A1 infusion is up (at the hit) */
const attackElement = (c: SimContext, s: KeqingState): HitElement =>
  c.characterFrame('Keqing') < s.infuseEnd ? 'electro' : 'physical'

type Hit = Parameters<SimContext['hit']>[1]
/** A hit whose element (the A1 infusion) is decided when it lands */
const infusableHit = (
  ctx: SimContext,
  s: KeqingState,
  delay: number,
  hit: Omit<Hit, 'element'>
) => ctx.at(delay, (c) => c.hit(0, { ...hit, element: attackElement(c, s) }))

/** C6: the stacks up now, one per source (four independent sources: up to 4) */
function c6Stacks(ctx: SimContext, s: KeqingState) {
  const own = ctx.characterFrame('Keqing')
  const stacks = Object.values(s.c6Until).filter((until) => own < until).length
  ctx.state('Keqing', ['Keqing', 'c6Stack'], stacks ? `${stacks}` : '')
}

/** C6: a source's Electro stack, `delay` frames from now for 8 s of her clock (kqmsim's hitlag mod) */
function c6Use(ctx: SimContext, s: KeqingState, src: C6Source, delay = 0) {
  if (ctx.constellation('Keqing') < 6) return
  const use = (c: SimContext) => {
    s.c6Until[src] = c.characterFrame('Keqing') + 480
    c6Stacks(c, s)
    c.atCharacter('Keqing', 480, (end) => c6Stacks(end, s))
  }
  if (delay > 0) ctx.at(delay, use)
  else use(ctx)
}

/**
 * C2: a Normal or Charged Attack hit on an Electro-affected enemy drops a particle half the time,
 * then 5 s of cooldown on her clock from a drop (game files' Keqing_DropBall_Talent, kqmsim): the
 * expected particle, from the chance its cooldown is not running
 */
function c2Particle(ctx: SimContext, s: KeqingState) {
  if (ctx.absorb(['electro']) !== 'electro') return
  const own = ctx.characterFrame('Keqing')
  s.c2Drops = s.c2Drops.filter((drop) => drop.until >= own)
  // (Enlightened: a 100% chance)
  const chance =
    (1 - s.c2Drops.reduce((n, drop) => n + drop.chance, 0)) / (betaKits ? 1 : 2)
  if (chance <= 0) return
  turretParticles(ctx, 0, chance, 'Keqing')
  s.c2Drops.push({ chance, until: own + 300 })
}

/** The Skill's 2 or 3 particles from a recast slash or Thunderclap Slash hit (0.6 s ICD) */
function skillParticles(ctx: SimContext, delay: number, label: string) {
  particleMarker(ctx, delay, label)
  turretParticles(ctx, delay, 2.5)
}

/** C4's Electro-related reactions (marked on the hit that triggers them) */
const C4_REACTIONS = new Set([
  'overloaded',
  'electroCharged',
  'lunarCharged',
  'superconduct',
  'stellarConduct',
  'quicken',
  'aggravate',
])

export const kit = defineKit({
  characterKey: 'Keqing',
  element: 'electro',
  source: `${GCSIM}/keqing`,
  init: (): KeqingState => ({
    stiletto: false,
    stilettoEnd: -1e9,
    infuseEnd: -1e9,
    c6Until: { attack: -1e9, charge: -1e9, skill: -1e9, burst: -1e9 },
    c2Drops: [],
    thunderbrandUntil: -1,
  }),
  // a recast (the Stiletto is up) does not wait for the skill's cooldown
  cooldownKey: (s: KeqingState, action) =>
    action.kind === 'skill'
      ? s.stiletto
        ? undefined
        : 'skill'
      : action.kind === 'burst'
        ? 'burst'
        : undefined,
  // E while the Lightning Stiletto is up is the recast: she blinks to it and slashes (its own frames)
  variant(_ctx, s: KeqingState, action) {
    return action.kind === 'skill' && s.stiletto
      ? {
          key: 'slash',
          label: 'Stellar Restoration (blink slash)',
          mode: 'Lightning Stiletto',
        }
      : undefined
  },
  staminaCost: (_ctx, _s: KeqingState, action) =>
    action.kind === 'charged' ? 25 : undefined,
  act(ctx, s: KeqingState, action, previous) {
    const c = ctx.constellation('Keqing')
    switch (action.kind) {
      case 'normal':
        return normalString(
          keqingNormals,
          action.count ?? 1,
          (i, d, j) => {
            // C6: each Normal Attack refreshes its stack when it starts
            if (j === 0)
              c6Use(ctx, s, 'attack', d - keqingNormals[i].hitmarks[0])
            // the 4th Normal Attack has two hits: the sheet's nodes 3 and 4
            const node = i < 3 ? i : i === 3 ? 3 + j : 5
            infusableHit(ctx, s, d, {
              path: ['normal', `${node}`],
              tag: 'normal',
              applies: true,
              icd: 'normal',
              label: `N${i + 1}${i === 3 ? ` (${j + 1})` : ''}`,
            })
          },
          ctx
        )
      case 'charged': {
        c6Use(ctx, s, 'charge')
        // Thunderclap Slash: with the Stiletto up, it is spent for two Electro hits
        const thunderclap = s.stiletto
        s.stiletto = false
        for (const [node, d] of [
          ['dmg1', 21],
          ['dmg2', 24],
        ] as const) {
          infusableHit(ctx, s, d, {
            path: ['charged', node],
            tag: 'charged',
            applies: true,
            icd: 'normal',
            label: 'Charged Attack',
          })
          if (thunderclap) {
            ctx.hit(d, {
              path: ['skill', 'thunderclap'],
              tag: 'skill',
              element: 'electro',
              applies: true,
              durability: 50,
              icd: 'skill',
              label: 'Thunderclap Slash',
            })
            if (node === 'dmg1') skillParticles(ctx, d, 'Thunderclap Slash')
          }
        }
        return {
          frames: 36,
          framesInto: { skill: 35, burst: 35, dash: 24, jump: 24, swap: 24 },
        }
      }
      case 'skill': {
        if (s.stiletto) {
          // Stellar Restoration recast: C1's two hits, then the slash (no cooldown)
          if (c >= 1)
            for (const d of [3, 16])
              ctx.hit(d, {
                path: ['constellation1', 'dmg'],
                tag: 'skill',
                noSacrificial: true,
                element: 'electro',
                applies: true,
                icd: 'skill',
                label: 'Stellar Restoration (C1)',
              })
          ctx.hit(16, {
            path: ['skill', 'slash'],
            tag: 'skill',
            element: 'electro',
            applies: true,
            durability: 50,
            icd: 'skill',
            label: 'Stellar Restoration (slash)',
          })
          // (kqmsim and game files: 0.09 s of hitlag)
          ctx.hit(16, {
            path: ['_marker', 'hitlag'],
            tag: 'other',
            element: 'physical',
            animationPause: 6,
            label: 'Stellar Restoration (slash) hitlag',
          })
          skillParticles(ctx, 16, 'Stellar Restoration (slash)')
          // A1: the Electro infusion "for 5s" from the recast (game text; gcsim has 5.33 s) (modelled
          // as on: the sheet needs ascension 1+)
          ctx.note(
            'Keqing: the A1 infusion after a recast is modelled as on (ascension 1+)'
          )
          ctx.buff('Keqing', ['Keqing', 'afterRecast'], 'afterRecast', 0, 300, {
            recipient: 'Keqing',
            hitlag: 'recipient',
          })
          s.infuseEnd = ctx.characterFrame('Keqing') + 300
          s.stiletto = false
          // C6: the recast is an Elemental Skill too (game text: "when initiating ... Elemental
          // Skill"; gcsim only counts the first cast)
          c6Use(ctx, s, 'skill')
          return withHitlag(
            {
              frames: 43,
              framesInto: { normal: 42, dash: 16, jump: 16, swap: 42 },
            },
            { hitmarks: [16], hitlag: [6] }
          )
        }
        // Stellar Restoration: the Lightning Stiletto stays 5.3 s; the skill's cooldown starts
        // 20 frames in
        ctx.hit(25, {
          path: ['skill', 'stiletto'],
          tag: 'skill',
          element: 'electro',
          applies: true,
          icd: 'none',
          label: 'Stellar Restoration',
        })
        // C6: the first skill (not the recast) gives a stack
        c6Use(ctx, s, 'skill')
        s.stiletto = true
        s.stilettoEnd = ctx.now + 320
        ctx.at(320, (c2) => {
          if (c2.now >= s.stilettoEnd) s.stiletto = false
        })
        return {
          cooldown: { key: 'skill', frames: 450, delay: 20 },
          frames: 37,
          framesInto: { normal: 36, skill: 35, dash: 21, jump: 21, swap: 28 },
        }
      }
      case 'burst': {
        c6Use(ctx, s, 'burst')
        // A4: CRIT Rate and Energy Recharge for 8 s (her hitlag extends it)
        ctx.buff('Keqing', ['Keqing', 'afterBurst'], 'afterBurst', 0, 480, {
          recipient: 'Keqing',
          hitlag: 'recipient',
        })
        // Starward Sword: the initial hit, 8 slashes 11 frames apart from frame 82, the final hit
        ctx.hit(56, {
          path: ['burst', 'initial'],
          tag: 'burst',
          element: 'electro',
          applies: true,
          icd: 'burst',
          label: 'Starward Sword (initial)',
        })
        for (let t = 82; t < 162; t += 11)
          ctx.hit(t, {
            path: ['burst', 'slash'],
            tag: 'burst',
            element: 'electro',
            applies: true,
            icd: 'burst',
            label: 'Starward Sword (slash)',
          })
        ctx.hit(197, {
          path: ['burst', 'final'],
          tag: 'burst',
          element: 'electro',
          applies: true,
          icd: 'burst',
          label: 'Starward Sword (final)',
        })
        return {
          cooldown: { key: 'burst', frames: 720, delay: 52 },
          frames: 124,
          framesInto: { normal: 123, skill: 123, swap: 122 },
        }
      }
      case 'plunge':
        ctx.note(
          'Keqing: a plunging attack is modelled as the low plunge (no collision)'
        )
        infusableHit(ctx, s, 46, {
          path: ['plunging', 'low'],
          tag: 'plunge',
          applies: true,
          icd: 'none',
          label: 'Low Plunge',
        })
        return {
          frames: 73,
          framesInto: { normal: 57, skill: 57, burst: 58, dash: 46, swap: 60 },
        }
      // template dash (Girl body)
      case 'dash':
        return { frames: 20, framesInto: { jump: 4 } }
      // template jump (Girl body): 34 frames after a dash, else 31
      case 'jump':
        return templateJump('girl', 'sword', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
  onHit(ctx, s: KeqingState, hit) {
    if (
      betaKits &&
      !hit.path[0].startsWith('_') &&
      hit.path[0] !== 'reaction'
    ) {
      const node = hit.path.join('.')
      const own = hit.characterKey === 'Keqing'
      if (own && node === 'skill.stiletto' && accord(ctx))
        applyThunderbrand(ctx, s)
      else if (
        own &&
        node === 'burst.initial' &&
        ctx.constellation('Keqing') >= 2
      )
        burstStrike(ctx, s)
      else if (own && node === 'burst.final' && accord(ctx)) burstStrike(ctx, s)
      else if (
        own &&
        node === 'charged.dmg1' &&
        accord(ctx) &&
        thunderbranded(ctx, s)
      ) {
        s.thunderbrandUntil = -1
        starslash(ctx)
      }
      if (
        hit.characterKey !== hit.onField &&
        ctx.constellation('Keqing') >= 4 &&
        thunderbranded(ctx, s)
      )
        ctx.buff('Keqing', ['Keqing', 'c4Thunderbrand'], 'on', 0, 600)
    }
    // C4: an Electro reaction she triggers gives +25% ATK for 10 s
    if (
      hit.characterKey === 'Keqing' &&
      ctx.constellation('Keqing') >= 4 &&
      ((hit.path[0] === '_reaction' && C4_REACTIONS.has(hit.path[1])) ||
        (hit.path[0] === 'reaction' && hit.path[1] === 'hyperbloom'))
    )
      ctx.buff('Keqing', ['Keqing', 'afterReact'], 'afterReact', 0, 600, {
        hitlag: 'recipient',
      })
    // (kqmsim's callback reads the aura after the hit applied its own Electro)
    if (
      hit.characterKey === 'Keqing' &&
      hit.onField === 'Keqing' &&
      (hit.tag === 'normal' || hit.tag === 'charged') &&
      ctx.constellation('Keqing') >= 2
    )
      ctx.at(0, (c) => c2Particle(c, s))
  },
})
