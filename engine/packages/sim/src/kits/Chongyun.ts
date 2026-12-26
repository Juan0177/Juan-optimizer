import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharStat } from '@genshin-optimizer/gi/stats'
import { betaKits, partyHasAccord } from '../enlightened'
import type { SimContext, SimSnapshot } from '../types'
import { defineKit } from '../types'
import {
  airbornePlunge,
  flatEnergy,
  GCSIM,
  type NormalHit,
  normalString,
  rotationBuffsOf,
  statsOf,
  templateJump,
  withHitlag,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/chongyun, main as of 2026-11-10. */

const chongyunNormals: NormalHit[] = [
  {
    hitmarks: [26],
    hitlag: [10],
    toNormal: 30,
    toCharged: 30,
    toAbil: 26,
    frames: 30,
  },
  {
    hitmarks: [24],
    hitlag: [9],
    toNormal: 36,
    toCharged: 36,
    toAbil: 24,
    frames: 36,
  },
  {
    hitmarks: [41],
    hitlag: [11],
    toNormal: 57,
    toCharged: 57,
    toAbil: 41,
    frames: 57,
  },
  {
    hitmarks: [53],
    hitlag: [11],
    toNormal: 101,
    toCharged: 101,
    toAbil: 53,
    frames: 101,
  },
]

/** The default enemy's HP (the reference sims'), and the share of it that any rotation leaves */
const ENEMY_HP = 999999999
const ENEMY_HP_LEFT = 0.9

interface ChongyunState {
  /** Cast frame of the latest Layered Frost: an older field's expiry blade does not fire */
  src?: number
  /** The latest field: it appears at fieldStart and lasts until fieldEnd */
  fieldStart: number
  fieldEnd: number
  linger: number
  snapshot?: SimSnapshot
  /** The damage of the hits that were evaluated, how many those are, and how many landed */
  enemyDamage: number
  evaluated: number
  landed: number
  /** C4: its Energy's 2 s ICD ends (Chongyun's clock) */
  c4Ready: number
  /** Accord: the coordinated Spirit Blades' 3 s cooldown ends */
  bladeReady: number
  /** His hits call them until this frame of his clock (each of the field's ticks on him) */
  bladeUntil: number
}

/**
 * Enlightenment: Overbalanced (game files; no reference sim yet): with Accord (and A4, taken as
 * unlocked) his normal and charged hits in the field call Spirit Blades for 40% of Layered Frost's
 * DMG once every 3 s, 0.7 s after the hit, with A4's Cryo RES cut; Grand Accord's Skill DMG and
 * C6's CRIT DMG are the sheet's windows
 */
const BLADE_CD = 180
const BLADE_DELAY = 42
const accord = (ctx: SimContext) => betaKits && partyHasAccord(ctx.members)

/**
 * A1's attack speed, C2's cooldown cut and the Spirit Blades' trigger last 2.1 s from each of the
 * field's ticks, not the infusion's duration (game files)
 */
const FIELD_MODIFIER_FRAMES = 126

function infuseField(ctx: SimContext, s: ChongyunState, member: CharacterKey) {
  if (member === 'Chongyun')
    s.bladeUntil = ctx.characterFrame('Chongyun') + FIELD_MODIFIER_FRAMES
  if (ctx.constellation('Chongyun') >= 2)
    ctx.modifyCooldown('Chongyun', -0.15, FIELD_MODIFIER_FRAMES, member)
  if (
    !['sword', 'claymore', 'polearm'].includes(getCharStat(member).weaponType)
  )
    return
  ctx.infuse('cryo', 0, s.linger, member)
  ctx.modifyAttackSpeed('Chongyun', 0.08, FIELD_MODIFIER_FRAMES, member)
  ctx.buff('Chongyun', ['Chongyun', 'skill'], 'activeInArea', 0, s.linger, {
    recipient: member,
    hitlag: 'recipient',
  })
}

/** A spirit blade's hit, then A4's Cryo RES -10% for 8 s */
const spiritBlade = (
  c: SimContext,
  path: string[],
  label: string,
  snapshot?: ChongyunState['snapshot']
) => {
  c.hit(0, {
    path,
    tag: 'skill',
    element: 'cryo',
    applies: true,
    durability: 25,
    icd: 'none',
    label,
    blunt: true,
    poiseDamage: 100,
    states: [
      {
        owner: 'Chongyun',
        path: ['Chongyun', 'asc4'],
        value: c.hasBuff('Chongyun', ['Chongyun', 'asc4']) ? 'hit' : '',
      },
    ],
    ...(snapshot && statsOf(snapshot)),
  })
  c.buff('Chongyun', ['Chongyun', 'asc4'], 'hit', 0, 480, { hitlag: 'enemy' })
}

/** Layered Frost's A4 blade (on the field's expiry) */
const a4Blade = (c: SimContext, snapshot?: ChongyunState['snapshot']) =>
  spiritBlade(
    c,
    ['passive2', 'dmg'],
    'Spirit Blade (A4, field expiry)',
    snapshot
  )

/** Enlightened C6 (Accord): +60% CRIT DMG for 12 s from his Skill or Burst */
function c6Cast(ctx: SimContext) {
  if (ctx.constellation('Chongyun') >= 6 && accord(ctx))
    ctx.buff('Chongyun', ['Chongyun', 'c6AfterCast'], 'on', 0, 720, {
      hitlag: 'recipient',
    })
}

export const kit = defineKit({
  characterKey: 'Chongyun',
  element: 'cryo',
  source: `${GCSIM}/chongyun`,
  simOnlyBuffs: rotationBuffsOf(
    'Chongyun',
    {},
    { fieldActive: 0, c6AfterCast: 6 }
  ),
  init: (): ChongyunState => ({
    fieldStart: -1e9,
    fieldEnd: -1e9,
    linger: 180,
    enemyDamage: 0,
    evaluated: 0,
    landed: 0,
    c4Ready: -1,
    bladeReady: -1,
    bladeUntil: -1,
  }),
  // C4: his hits on a Cryo-affected enemy restore 1 Energy (the game text; the reference 2), once
  // per 2 s, while he is on the field; checked after the hit applied its own Cryo (kqmsim's callback)
  onHit(ctx, s: ChongyunState, hit) {
    if (
      hit.characterKey === 'Chongyun' &&
      (hit.tag === 'normal' || hit.tag === 'charged') &&
      ctx.characterFrame('Chongyun') < s.bladeUntil &&
      ctx.now >= s.bladeReady &&
      accord(ctx)
    ) {
      s.bladeReady = ctx.now + BLADE_CD
      ctx.at(BLADE_DELAY, (c) =>
        spiritBlade(
          c,
          ['lockedPassive', 'bladeDmg'],
          'Spirit Blade (Enlightenment)'
        )
      )
    }
    if (
      hit.characterKey !== 'Chongyun' ||
      hit.path[0].startsWith('_') ||
      ctx.constellation('Chongyun') < 4
    )
      return
    // (two tasks deep: an unreacted hit's aura attaches in a delay-0 task queued after this one)
    ctx.at(0, (next) =>
      next.at(0, (after) => {
        const frame = after.characterFrame('Chongyun')
        if (
          after.onField !== 'Chongyun' ||
          frame < s.c4Ready ||
          after.absorb(['cryo']) !== 'cryo'
        )
          return
        s.c4Ready = frame + 121
        flatEnergy(after, 0, 1, 'Chongyun C4', { owner: 'Chongyun' })
      })
    )
  },
  onStart(ctx) {
    if (ctx.constellation('Chongyun') >= 6 && !ctx.damageTracked)
      ctx.note(
        'Chongyun C6: without damage evaluation, assumes full health and an enemy damaged by the first hit. Enemy HP thresholds require the damage evaluator.'
      )
  },
  onBeforeHit(ctx, s: ChongyunState, hit) {
    if (ctx.constellation('Chongyun') < 6) return
    if (hit.path[0].startsWith('_')) return
    if (hit.characterKey === 'Chongyun' && hit.tag === 'burst') {
      // Expected damage gives an expected enemy HP timeline. The default target
      // matches the fixed-build reference; outcomes close to this threshold
      // still require a joint HP/crit distribution rather than a mean.
      const enemyRatio = ctx.damageTracked
        ? Math.max(
            0,
            1 -
              (s.enemyDamage * (s.landed / Math.max(1, s.evaluated))) /
                (ctx.target.maxHp ?? ENEMY_HP)
          )
        : s.landed
          ? 1 - Number.EPSILON
          : 1
      hit.states = [
        ...(hit.states ?? []),
        {
          owner: 'Chongyun',
          path: ['Chongyun', 'c6'],
          value: enemyRatio < (ctx.hpRatio('Chongyun') ?? 1) ? 'on' : '',
        },
      ]
    }
    s.landed++
  },
  // (the default enemy, of no set HP, is below his full HP from its first damage on, and never
  // below what he has left once drained: each hit's damage evaluated then changes nothing and
  // costs a team calculation per hit)
  observesDamage(ctx, s: ChongyunState) {
    if (ctx.constellation('Chongyun') < 6) return false
    if (s.enemyDamage <= 0 || ctx.target.maxHp !== undefined) return true
    const ratio = ctx.hpRatio('Chongyun') ?? 1
    return ratio < 1 && ratio > ENEMY_HP_LEFT
  },
  onDamage(_ctx, s: ChongyunState, _hit, outcomes) {
    s.evaluated++
    s.enemyDamage += (outcomes ?? []).reduce(
      (sum, o) => sum + o.damage * o.probability,
      0
    )
  },
  onPartySwap(ctx, s: ChongyunState, _from, to) {
    if (ctx.now >= s.fieldStart && ctx.now < s.fieldEnd) infuseField(ctx, s, to)
  },
  act(ctx, s: ChongyunState, action, previous) {
    switch (action.kind) {
      case 'normal':
        return normalString(
          chongyunNormals,
          action.count ?? 1,
          (i, d) => {
            ctx.hit(d, {
              path: ['normal', `${i}`],
              tag: 'normal',
              element: 'physical',
              applies: true,
              icd: 'normal',
              label: `N${i + 1}`,
              blunt: true,
              poiseDamage: [105, 95, 121, 152][i],
            })
            // C1: the 4th hit also summons 3 Cryo blades (50% ATK each), 5 frames apart
            if (i === 3 && ctx.constellation('Chongyun') >= 1)
              for (let b = 0; b < 3; b++)
                ctx.hit(d + 5 * b, {
                  path: ['constellation1', 'dmg'],
                  tag: 'other',
                  element: 'cryo',
                  applies: true,
                  icd: 'none',
                  label: `C1 Spirit Blade ${b + 1}`,
                })
          },
          ctx
        )
      case 'charged':
        // gcsim has no charged attack for Chongyun (its ChargeAttack is not implemented)
        ctx.note(
          'Chongyun: the charged attack is not in gcsim (not modelled: no damage, default frames).'
        )
        return { frames: 30 }
      case 'skill': {
        const src = ctx.now
        // the previous field is still up: it expires now, its blade lands 45 frames after this
        // cast's hitmark (gcsim's A4 replacement), and the older expiry task is dropped
        const fieldUp = ctx.now >= s.fieldStart && ctx.now < s.fieldEnd
        const previousSnapshot = s.snapshot
        const snapshot = ctx.snapshot()
        s.snapshot = snapshot
        s.src = src
        if (fieldUp)
          ctx.at(36 + 45, (at) => {
            if (s.src === src) a4Blade(at, previousSnapshot)
          })
        // Spirit Blade: Chonghua's Layered Frost (hitmark 36, Cryo, Durability 50)
        ctx.hit(36, {
          path: ['skill', 'dmg'],
          tag: 'skill',
          element: 'cryo',
          applies: true,
          durability: 50,
          icd: 'skill',
          label: "Spirit Blade: Chonghua's Layered Frost",
          blunt: true,
          poiseDamage: 150,
          ...statsOf(snapshot),
        })
        const index =
          ctx.calculate('Chongyun', ['total', 'skillIndex']) ??
          (ctx.constellation('Chongyun') >= 5 ? 12 : 9)
        s.linger = Math.trunc(60 * Math.min(3, 2 + index / 10))
        ctx.atCharacter('Chongyun', 36, (at) => {
          if (s.src !== src) return
          s.fieldStart = at.now
          s.fieldEnd = at.now + 600
          if (accord(at))
            at.buff('Chongyun', ['Chongyun', 'fieldActive'], 'on', 0, 600)
        })
        c6Cast(ctx)
        for (let delay = 36; delay <= 636; delay += 60)
          ctx.at(delay, (at) => {
            if (s.src === src) infuseField(at, s, at.onField)
          })
        ctx.hit(36, {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          element: 'physical',
          animationPause: 6,
          label: 'Layered Frost hitlag',
        })
        // its expiry (655 frames after the cast) brings the A4 blade, if still the latest field
        ctx.at(655, (c) => {
          if (s.src === src) a4Blade(c, snapshot)
        })
        return withHitlag(
          {
            cooldown: { key: 'skill', frames: 900, delay: 34 },
            frames: 52,
            framesInto: { burst: 51, dash: 35, jump: 35, swap: 49 },
          },
          { hitmarks: [36], hitlag: [6] }
        )
      }
      case 'burst': {
        c6Cast(ctx)
        // Spirit Blade: Cloud-Parting Star (3 blades, + a 4th at C6), Cryo, ICD none
        for (const delay of [50, 59, 67])
          ctx.hit(delay, {
            path: ['burst', 'dmg'],
            tag: 'burst',
            element: 'cryo',
            applies: true,
            icd: 'none',
            label: 'Spirit Blade (Cloud-Parting Star)',
            blunt: true,
            poiseDamage: 100,
          })
        // C6 adds a fourth blade. Its HP-dependent bonus is checked on impact.
        if (ctx.constellation('Chongyun') >= 6)
          ctx.hit(77, {
            path: ['burst', 'dmg'],
            tag: 'burst',
            element: 'cryo',
            applies: true,
            icd: 'none',
            label: 'Spirit Blade (C6)',
            blunt: true,
            poiseDamage: 100,
          })
        return {
          cooldown: { key: 'burst', frames: 720 },
          frames: 79,
          framesInto: { normal: 64, skill: 64, dash: 64, jump: 66 },
        }
      }
      case 'plunge': {
        // gcsim's plunges need the team airborne (Xianyun's burst): assumed here; a high plunge
        ctx.note(
          "Chongyun: a plunge needs the team airborne (Xianyun's burst), assumed; modelled as a High Plunge."
        )
        // (gcsim's optional collision hit, a plunge parameter, is not modelled)
        // (the airborne jump allows a low plunge first: the high one starts the difference later)
        const lead =
          previous?.kind === 'jump' &&
          ctx.hasBuff('Xianyun', ['Xianyun', '_airborne'])
            ? airbornePlunge('claymore', 'high') -
              airbornePlunge('claymore', 'low')
            : 0
        ctx.hit(lead + 47, {
          path: ['plunging', 'high'],
          tag: 'plunge',
          element: 'physical',
          applies: true,
          icd: 'none',
          label: 'High Plunge',
        })
        return {
          frames: lead + 87,
          framesInto: {
            normal: lead + 58,
            skill: lead + 59,
            burst: lead + 58,
            dash: lead + 47,
            swap: lead + 71,
          },
        }
      }
      case 'dash':
        // Boy body: a 21-frame dash, which can jump after 2 frames
        return { frames: 21, framesInto: { jump: 2 } }
      case 'jump':
        // Boy body: 31 frames, 34 after a dash
        return templateJump('boy', 'claymore', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
})
