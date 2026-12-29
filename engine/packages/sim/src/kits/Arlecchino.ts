import type { SimContext } from '../types'
import { defineKit } from '../types'
import {
  flatEnergy,
  GCSIM,
  type NormalHit,
  normalString,
  pausedBy,
  templateJump,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/arlecchino, main as of 2026-11-10. */

/** Six normal attack steps (the 4th has two instances: both on the sheet's node 3) */
const arleNormals: NormalHit[] = [
  {
    hitmarks: [11],
    hitlag: [5],
    toNormal: 11,
    toCharged: 17,
    toAbil: 11,
    frames: 24,
  },
  {
    hitmarks: [16],
    hitlag: [5],
    toNormal: 21,
    toCharged: 26,
    toAbil: 16,
    frames: 31,
  },
  {
    hitmarks: [17],
    hitlag: [5],
    toNormal: 31,
    toCharged: 33,
    toAbil: 17,
    frames: 39,
  },
  {
    hitmarks: [24, 35],
    hitlag: [4, 0],
    toNormal: 49,
    toCharged: 49,
    toAbil: 35,
    frames: 55,
  },
  { hitmarks: [21], toNormal: 30, toCharged: 33, toAbil: 21, frames: 43 },
  {
    hitmarks: [44],
    hitlag: [5],
    toNormal: 58,
    toCharged: 55,
    toAbil: 44,
    frames: 59,
  },
]

interface ArleState {
  /** The Blood-Debt Directive on the enemy: the Skill frame that set it; undefined: none */
  directive?: number
  /** A1: it became a Due 5 s after it was applied (C2: at once) */
  directiveDue: boolean
  /** The Skill cooldown's key: Balemoon Rising resets it, so a new key is ready at once */
  skillEpoch: number
  /** The ICDs of C2's Balemoon Bloodfire, C6 and C4, to these frames of her clock */
  c2Icd: number
  c6Icd: number
  c4Icd: number
  /** The Skill's debt limit (1.45 Max HP) holds to this frame of her clock */
  limitUntil: number
  /** Debt gained since the Skill that set the limit */
  skillDebt: number
  /** Bond consumption's ICD (until this frame) */
  bondIcd: number
  /** The Burst's heal, which pays the Bond, lands at this frame */
  healAt: number
}

/** Masque of the Red Death: Normal Attacks are Pyro from 30% Bond of Life */
const MASQUE = 0.3 - 1e-9
const BOND_PATH = ['Arlecchino', 'bondPercent']
/** Her own clock: hitlag holds it */
const clock = (c: SimContext) => c.characterFrame('Arlecchino')
/** Her Bond of Life (a share of Max HP, 0 to 2) */
const bondOf = (c: SimContext) => c.bondRatio('Arlecchino')
/** The sheet's Bond of Life state: the debt in 5% steps (10% to 200%) */
const bondState = (debt: number) =>
  `${Math.min(200, Math.max(10, Math.round(debt * 20) * 5))}`
/** The Bond of Life level a hit reads (the sheet's conditional, for that frame only) */
function bondWindow(c: SimContext, minDebt: number) {
  const debt = bondOf(c)
  if (debt >= minDebt) c.buff('Arlecchino', BOND_PATH, bondState(debt), 0, 1)
}
/** Balemoon Rising's heal: only her own Burst heals her in combat */
const BURST_HEAL = 'Balemoon Rising (Heal)'

/**
 * C2's Balemoon Bloodfire, from the directive's absorption: the game's data fires it 0.75 s later
 * on her clock, the connection's delay on top (an in-game combat log: 49 frames; gcsim: 50)
 */
const BLOODFIRE_DELAY = 50
/** Out of a cancelled Charged Attack it lands at once (a 30 fps recording) */
const BLOODFIRE_DELAY_CANCELLED = 1

/** Blood-Debt Directive debt (of Max HP) by level */
const DIRECTIVE_DEBT = [0, 0.65, 1.3]

/**
 * Balemoon Rising and a Charged Attack absorb the nearby directive: its Bond of Life (limited to
 * 1.45 Max HP per Skill), C4's refund and C2's Bloodfire (A1 assumed, as in Illuga's kit).
 */
function absorbDirective(
  c: SimContext,
  s: ArleState,
  bloodfireDelay = BLOODFIRE_DELAY
) {
  if (s.directive === undefined) return
  s.directive = undefined
  const now = clock(c)
  const cons = c.constellation('Arlecchino')
  // A1 upgrades it after 5 s (C2: it starts upgraded)
  const level = cons >= 2 || s.directiveDue ? 2 : 1
  let add = DIRECTIVE_DEBT[level]
  if (now <= s.limitUntil) add = Math.min(1.45 - s.skillDebt, add)
  if (add > 0) {
    s.skillDebt += add
    c.addBond('Arlecchino', add)
  }
  if (cons >= 4 && now > s.c4Icd) {
    s.c4Icd = now + 600
    c.reduceCooldown('burst', 120)
    flatEnergy(c, 0, 15, 'Arlecchino C4', { owner: 'Arlecchino' })
  }
  if (cons >= 2 && level >= 2 && now > s.c2Icd) {
    s.c2Icd = now + 600
    c.atCharacter('Arlecchino', bloodfireDelay, (c2) =>
      c2.hit(0, {
        path: ['constellation2', 'bloodfireDmg'],
        tag: 'other',
        element: 'pyro',
        applies: true,
        icd: 'none',
        label: 'Balemoon Bloodfire (C2)',
      })
    )
  }
}

/** One Blood-Debt Directive tick (every 5 s, `count` left) while the directive from `src` stands */
function directiveTick(
  c: SimContext,
  s: ArleState,
  src: number,
  count: number
) {
  if (s.directive !== src) return
  c.hit(0, {
    path: ['skill', 'sigilDmg'],
    tag: 'skill',
    element: 'pyro',
    applies: true,
    icd: 'arlecchinoElementalArt',
    label: 'Blood-Debt Directive',
  })
  s.directiveDue = true
  if (count > 1) c.atEnemy(300, (c2) => directiveTick(c2, s, src, count - 1))
}

export const kit = defineKit({
  characterKey: 'Arlecchino',
  element: 'pyro',
  source: `${GCSIM}/arlecchino`,
  chargeFollows: 'nothing',
  init: (): ArleState => ({
    skillEpoch: 0,
    directiveDue: false,
    c2Icd: -1e9,
    c6Icd: -1e9,
    c4Icd: -1e9,
    limitUntil: -1e9,
    skillDebt: 0,
    bondIcd: -1e9,
    healAt: -1,
  }),
  act(ctx, s: ArleState, action, previous) {
    switch (action.kind) {
      case 'normal': {
        ctx.note(
          'Arlecchino: Bond of Life starts at 0% and is gained from the Blood-Debt Directive (absorbed by Charged Attacks and the burst); at 30%+ (Masque of the Red Death) Normal Attacks are Pyro with the bonus, each hit consuming 7.5% of the debt and cutting the Skill cooldown by 0.8 s.'
        )
        return normalString(
          arleNormals,
          action.count ?? 1,
          (i, d) =>
            ctx.at(d, (c) => {
              const masque = bondOf(c) >= MASQUE
              if (masque) bondWindow(c, MASQUE)
              c.hit(0, {
                path: ['normal', `${i}`],
                tag: 'normal',
                element: masque ? 'pyro' : 'physical',
                applies: true,
                icd: 'normal',
                label: `N${i + 1}`,
              })
              // Bond consumption (2-frame ICD): -7.5% of the debt, Skill cooldown -0.8 s
              if (masque && c.now >= s.bondIcd) {
                s.bondIcd = c.now + 2
                c.consumeBond('Arlecchino', 0.075 * bondOf(c))
                c.reduceCooldown(`skill${s.skillEpoch}`, 48)
              }
            }),
          ctx,
          // (only the Pyro form's 4th attack pauses her, with the Bond the hits before it leave)
          (row, i, step) =>
            i === 3 &&
            (ctx.now < s.healAt ||
              bondOf(ctx) * 0.925 ** (step + Math.floor(step / 6)) < MASQUE)
              ? { ...row, hitlag: [0, 0] }
              : row
        )
      }
      case 'charged': {
        // Cancelled out of a Normal Attack, the windup is 12 frames shorter
        const w = previous?.kind === 'normal' ? 12 : 0
        ctx.frameTrace?.windups.push({ at: 0, frames: -w })
        ctx.at(12 - w, (c2) =>
          absorbDirective(
            c2,
            s,
            action.cancel ? BLOODFIRE_DELAY_CANCELLED : BLOODFIRE_DELAY
          )
        )
        if (action.cancel) return { frames: 13 - w }
        ctx.at(37 - w, (c2) => {
          // the sheet's Pyro infusion follows the Bond of Life state (Masque of the Red Death)
          const masque = bondOf(c2) >= MASQUE
          if (masque) bondWindow(c2, MASQUE)
          c2.hit(0, {
            path: ['charged', 'dmg'],
            tag: 'charged',
            element: masque ? 'pyro' : 'physical',
            applies: true,
            icd: 'charged',
            icdGroup: 'PoleExtraAttack',
            label: 'Charged Attack',
          })
        })
        return pausedBy(
          ctx,
          {
            frames: 60 - w,
            framesInto: {
              normal: 42 - w,
              charged: 53 - w,
              skill: 42 - w,
              burst: 42 - w,
              dash: 37 - w,
              jump: 37 - w,
              swap: 58 - w,
              // (a written wait starts at CanQueueAfter: the hitmark)
              wait: 37 - w,
            },
          },
          { hitmarks: [37 - w], hitlag: [5] }
        )
      }
      case 'skill': {
        // All Is Ash: Spike (17), Cleave (38); the Cleave puts a Blood-Debt Directive on the enemy
        ctx.hit(17, {
          path: ['skill', 'spikeDmg'],
          tag: 'skill',
          element: 'pyro',
          applies: true,
          icd: 'arlecchinoElementalArt',
          label: 'All Is Ash (Spike)',
        })
        ctx.hit(38, {
          path: ['skill', 'finalDmg'],
          tag: 'skill',
          element: 'pyro',
          applies: true,
          icd: 'none',
          label: 'All Is Ash (Cleave)',
        })
        // the directive's 2 sigil ticks, 5 s apart from the Cleave, and its 30 s; a new Skill
        // replaces it
        ctx.at(38, (c2) => {
          const src = c2.now
          s.directive = src
          s.directiveDue = false
          // (the enemy's clock, from after the Cleave's own pause)
          c2.at(0, (c3) => {
            c3.atEnemy(300, (c4) => directiveTick(c4, s, src, 2))
            c3.atEnemy(1801, () => {
              if (s.directive === src) s.directive = undefined
            })
          })
        })
        // the Skill's debt limit (1.45 Max HP, 35 s) starts at 39
        ctx.at(39, (c2) => {
          s.limitUntil = clock(c2) + 2100
          s.skillDebt = 0
        })
        // C6: Normal and Burst CRIT +10% / +70% for 20 s after the Skill (15 s ICD)
        if (ctx.constellation('Arlecchino') >= 6)
          ctx.at(38, (c2) => {
            if (clock(c2) <= s.c6Icd) return
            s.c6Icd = clock(c2) + 900
            c2.buff(
              'Arlecchino',
              ['Arlecchino', 'c6AfterSkill'],
              'on',
              0,
              1201,
              {
                hitlag: 'recipient',
              }
            )
          })
        return pausedBy(
          ctx,
          {
            cooldown: { key: `skill${s.skillEpoch}`, frames: 1800, delay: 16 },
            frames: 77,
            framesInto: {
              normal: 70,
              charged: 65,
              burst: 70,
              dash: 72,
              jump: 73,
              swap: 60,
            },
          },
          { hitmarks: [38], hitlag: [4] }
        )
      }
      case 'burst':
        // Balemoon Rising (110); absorbs the directives at 22 (their sigil ticks stop)
        ctx.at(110, (c2) => {
          // C6's bonus reads the Bond of Life at the hit
          bondWindow(c2, 0.05)
          c2.hit(0, {
            path: ['burst', 'burstDmg'],
            tag: 'burst',
            element: 'pyro',
            applies: true,
            icd: 'none',
            label: 'Balemoon Rising',
          })
        })
        ctx.at(22, (c2) => absorbDirective(c2, s))
        // its heal, 1.5x the debt + 1.5x ATK with her healing bonuses, pays all of the debt first
        // (kqmsim arlecchino/burst.go; without tracked HP the debt is cleared all the same)
        s.healAt = ctx.now + 123
        ctx.at(123, (c2) => {
          const max = c2.calculate('Arlecchino', ['total', 'hp']) ?? 0
          const atk = c2.calculate('Arlecchino', ['total', 'atk']) ?? 0
          const bonus =
            1 +
            (c2.calculate('Arlecchino', ['total', 'heal_']) ?? 0) +
            (c2.calculate('Arlecchino', ['total', 'incHeal_']) ?? 0)
          const amount = (1.5 * bondOf(c2) * max + 1.5 * atk) * bonus
          c2.healAmount('Arlecchino', 'Arlecchino', amount, BURST_HEAL)
          if (!c2.healthTracked) c2.clearBond('Arlecchino')
        })
        // it also resets the Skill's cooldown (at frame 107; the Skill can't come before frame 146 anyway)
        s.skillEpoch++
        return {
          cooldown: { key: 'burst', frames: 900 },
          frames: 146,
          framesInto: {
            normal: 113,
            charged: 124,
            dash: 111,
            jump: 113,
            swap: 145,
          },
        }
      case 'plunge':
        // gcsim's low plunge (no collision); a plain "P" has no height in the rotation text
        ctx.at(47, (c2) => {
          const masque = bondOf(c2) >= MASQUE
          if (masque) bondWindow(c2, MASQUE)
          c2.hit(0, {
            path: ['plunging', 'low'],
            tag: 'plunge',
            element: masque ? 'pyro' : 'physical',
            applies: true,
            icd: 'none',
            label: 'Low Plunge',
          })
        })
        return {
          frames: 79,
          framesInto: {
            normal: 62,
            charged: 69,
            skill: 60,
            burst: 61,
            jump: 78,
            swap: 63,
          },
        }
      case 'dash':
        return { frames: 22, framesInto: { jump: 3 } }
      case 'jump':
        // the jump is longer after a dash
        return templateJump('lady', 'polearm', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
  cooldownKey: (s: ArleState, action) =>
    action.kind === 'skill'
      ? `skill${s.skillEpoch}`
      : action.kind === 'burst'
        ? 'burst'
        : undefined,
  // heal-immune in combat: only her own Burst heals her
  onBeforeHeal: (_ctx, _s, heal) =>
    heal.source === 'Arlecchino' && heal.label === BURST_HEAL ? undefined : 0,
})
