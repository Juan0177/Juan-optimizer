import type {
  ActionResult,
  HitElement,
  NormalStateStart,
  SimContext,
} from '../types'
import { defineKit, SPECIAL_NORMAL } from '../types'
import {
  delayed,
  flatEnergy,
  GCSIM,
  joined,
  type NormalHit,
  normalString,
  pressFrames,
  rotationBuffsOf,
  templateJump,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/nilou, main as of 2026-11-10. */

/** Three normal attack steps (outside Pirouette and Lunar Prayer) */
const nilouNormals: NormalHit[] = [
  {
    hitmarks: [12],
    hitlag: [6],
    toNormal: 20,
    toCharged: 24,
    toAbil: 12,
    frames: 24,
  },
  {
    hitmarks: [9],
    hitlag: [6],
    // (gcsim's count sheet; its code has the two swapped)
    toNormal: 27,
    toCharged: 21,
    toAbil: 9,
    frames: 27,
  },
  {
    hitmarks: [17],
    hitlag: [8],
    toNormal: 58,
    toCharged: 58,
    toAbil: 17,
    frames: 58,
  },
]

/** Sword Dance: the normal attack in Pirouette or Lunar Prayer, by step (step 3 is Luminous Illusion) */
const sword: { node: string; label: string; hit: NormalHit }[] = [
  {
    node: 'dance1Dmg',
    label: 'Sword Dance 1',
    hit: {
      hitmarks: [14],
      toNormal: 18,
      toCharged: 20,
      toAbil: 14,
      frames: 20,
    },
  },
  {
    node: 'dance2Dmg',
    label: 'Sword Dance 2',
    hit: {
      hitmarks: [12],
      toNormal: 23,
      toCharged: 23,
      toAbil: 12,
      frames: 23,
    },
  },
  {
    node: 'moonDmg',
    label: 'Luminous Illusion',
    hit: {
      hitmarks: [35],
      toNormal: 55,
      toCharged: 60,
      toAbil: 35,
      frames: 60,
    },
  },
]

/** Whirling Steps: the Skill in Pirouette, by step (step 3 is the Water Wheel) */
const whirl: {
  node: string
  label: string
  hit: number
  frames: number
  into: NonNullable<ActionResult['framesInto']>
}[] = [
  {
    node: 'whirl1Dmg',
    label: 'Whirling Steps 1',
    hit: 21,
    frames: 33,
    into: { normal: 27, skill: 27, dash: 26, jump: 27, swap: 31 },
  },
  {
    node: 'whirl2Dmg',
    label: 'Whirling Steps 2',
    hit: 29,
    frames: 62,
    into: { normal: 40, skill: 32, burst: 40, dash: 36, jump: 37 },
  },
  {
    node: 'wheelDmg',
    label: 'Water Wheel',
    hit: 43,
    frames: 63,
    into: { dash: 57, jump: 57, swap: 61 },
  },
]

/** Lunar Prayer, after Pirouette's 3rd Sword Dance step: 8 s */
const LUNAR_PRAYER = 8 * 60

interface NilouState {
  /** The Sword Dance / Whirling Steps step (0..2) of the cycle; reset when she swaps out */
  step: number
  /** Timed statuses: their end frame (cleared when it passes) */
  timed: Partial<Record<'pirouette' | 'lunar' | 'bounty', number>>
  /** Identifies the running Tranquility Aura (a new one replaces it) */
  aura: number
}

/** Sets a timed status to end after `end`, its last frame; it is cleared then (a later end is set by its own call) */
function arm<K extends string>(
  ctx: SimContext,
  timed: Partial<Record<K, number>>,
  key: K,
  end: number
) {
  timed[key] = end
  ctx.at(end - ctx.now + 1, (c2) => {
    const e = timed[key]
    if (e !== undefined && c2.now > e) delete timed[key]
  })
}

const ELEMENTS: HitElement[] = [
  'physical',
  'geo',
  'hydro',
  'electro',
  'dendro',
  'pyro',
  'cryo',
  'anemo',
]

/** Golden Chalice's Bounty (A1) needs the whole party Dendro or Hydro, with at least one Dendro */
function bloomParty(ctx: SimContext): boolean {
  const total = ELEMENTS.reduce((n, e) => n + ctx.partyCount(e), 0)
  return (
    ctx.partyCount('dendro') >= 1 &&
    ctx.partyCount('hydro') + ctx.partyCount('dendro') === total
  )
}

/**
 * Tranquility Aura: a Hydro application (no damage, 25 durability, the Nilou ICD group) every 0.5 s
 * for 12 s (18 s with C1) after Whirling Steps' 3rd step. It goes on when she leaves the field.
 */
function tranquility(ctx: SimContext, s: NilouState) {
  const id = ++s.aura
  // (gcsim: a hitlag-affected status, active on its expiry frame, ticking on her clock: 25 ticks
  // in 12 s)
  const end =
    ctx.characterFrame('Nilou') +
    (ctx.constellation('Nilou') >= 1 ? 18 : 12) * 60
  const tick = (cx: SimContext) => {
    if (s.aura !== id || cx.characterFrame('Nilou') > end) return
    cx.hit(1, {
      characterKey: 'Nilou',
      path: ['_marker', 'tranquilityAura'],
      tag: 'other',
      element: 'hydro',
      applies: true,
      durability: 25,
      icd: 'NilouTranquilityAura',
      icdGroup: 'Nilou',
      label: 'Tranquility Aura',
    })
    cx.atCharacter('Nilou', 30, tick)
  }
  tick(ctx)
}

/**
 * The 3rd step of a Pirouette ends it: A1 (Golden Chalice's Bounty, 30 s) when the party is bloom
 * (Dendro/Hydro), then Lunar Prayer (8 s, Sword Dance) for Sword Dance, or the Tranquility Aura
 * (Hydro applications) for Whirling Steps.
 */
function pirouetteEnd(c: SimContext, s: NilouState, dance: boolean) {
  delete s.timed.pirouette
  if (bloomParty(c)) {
    arm(c, s.timed, 'bounty', c.now + 30 * 60)
    c.buff('Nilou', ['Nilou', 'a1AfterSkill'], 'on', 0, 30 * 60, {
      hitlag: 'recipient',
    })
  }
  if (dance) arm(c, s.timed, 'lunar', c.now + LUNAR_PRAYER)
  else tranquility(c, s)
}

/**
 * Normal attacks in Pirouette or Lunar Prayer: `count` Sword Dance steps from the current step (fewer
 * when it ends first). In Pirouette the 3rd step (frame 35) ends it, 30 frames after the step starts,
 * for Lunar Prayer; C4 gives +50% burst DMG for 8 s after that step's hit.
 */
function swordDance(
  ctx: SimContext,
  s: NilouState,
  count: number
): ActionResult {
  let pirouette = s.timed.pirouette !== undefined
  let left = (s.timed.pirouette ?? s.timed.lunar!) - ctx.now
  let next = 0
  let lastStart = 0
  let lastIdx = s.step
  const normalStarts: NormalStateStart[] = []
  for (let n = 0; n < count && (!n || next <= left); n++) {
    const start = next
    normalStarts.push({ offset: start, index: SPECIAL_NORMAL })
    ctx.queueFrom(start)
    const idx = s.step
    const step = sword[idx]
    lastStart = start
    lastIdx = idx
    const hitAt = start + step.hit.hitmarks[0]
    ctx.hit(hitAt, {
      path: ['skill', step.node],
      tag: 'skill',
      element: 'hydro',
      applies: true,
      icd: 'skill',
      label: step.label,
    })
    if (pirouette && idx === 2) {
      pirouette = false
      left = start + 30 + LUNAR_PRAYER
      // C4: the third step's hit restores 15 Energy (and +50% burst DMG for 8 s)
      if (ctx.constellation('Nilou') >= 4) {
        ctx.buff('Nilou', ['Nilou', 'c4AfterPirHit'], 'on', hitAt, 8 * 60, {
          hitlag: 'recipient',
        })
        flatEnergy(ctx, hitAt, 15, 'Nilou C4')
      }
      const endAt = start + 30
      ctx.at(endAt, (c2) => pirouetteEnd(c2, s, true))
    }
    s.step = (idx + 1) % 3
    next += pressFrames(step.hit, ctx.normalAttackSpeed(n > 0)).framesInto
      .normal
  }
  const last = pressFrames(
    sword[lastIdx].hit,
    ctx.normalAttackSpeed(normalStarts.length > 1)
  )
  return { normalStarts, ...delayed(last, lastStart) }
}

/** Whirling Steps (the Skill in Pirouette): one step; the 3rd step ends the Pirouette (40 frames) */
function whirlingSteps(ctx: SimContext, s: NilouState): ActionResult {
  const idx = s.step
  const w = whirl[idx]
  ctx.hit(w.hit, {
    path: ['skill', w.node],
    tag: 'skill',
    element: 'hydro',
    applies: true,
    icd: 'skill',
    label: w.label,
  })
  if (idx === 2) {
    if (ctx.constellation('Nilou') >= 4) {
      ctx.buff('Nilou', ['Nilou', 'c4AfterPirHit'], 'on', w.hit, 8 * 60, {
        hitlag: 'recipient',
      })
      flatEnergy(ctx, w.hit, 15, 'Nilou C4')
    }
    ctx.at(40, (c2) => pirouetteEnd(c2, s, false))
  }
  s.step = (idx + 1) % 3
  return { frames: w.frames, framesInto: w.into }
}

export const kit = defineKit({
  characterKey: 'Nilou',
  element: 'hydro',
  source: `${GCSIM}/nilou`,
  simOnlyBuffs: rotationBuffsOf('Nilou', {
    a1AfterSkill: 0,
    a1AfterHit: 0,
    c2Hydro: 2,
    c2Dendro: 2,
  }),
  init: (): NilouState => ({ step: 0, timed: {}, aura: 0 }),
  // In Pirouette (and Lunar Prayer after it) her normal attacks are Sword Dance steps, and in
  // Pirouette her E is a Whirling Steps step: each with its own frames
  variant(_ctx, s: NilouState, action) {
    const pirouette = s.timed.pirouette !== undefined
    if (action.kind === 'normal' && (pirouette || s.timed.lunar !== undefined))
      return {
        key: 'dance',
        label: 'Sword Dance',
        mode: 'Pirouette or Lunar Prayer',
      }
    if (action.kind === 'skill' && pirouette)
      return { key: 'whirl', label: 'Whirling Steps', mode: 'Pirouette' }
    return undefined
  },
  act(ctx, s: NilouState, action, previous) {
    switch (action.kind) {
      case 'normal': {
        const count = action.count ?? 1
        const plain = (c: SimContext, n: number) =>
          normalString(
            nilouNormals,
            n,
            (i, d) =>
              c.hit(d, {
                path: ['normal', `${i}`],
                tag: 'normal',
                element: 'physical',
                applies: true,
                icd: 'normal',
                label: `N${i + 1}`,
              }),
            c
          )
        if (s.timed.pirouette === undefined && s.timed.lunar === undefined)
          return plain(ctx, count)
        const dance = swordDance(ctx, s, count)
        return joined(ctx, dance, count - dance.normalStarts!.length, plain)
      }
      case 'charged':
        // (no Charged Attacks under Pirouette or Lunar Prayer)
        if (s.timed.pirouette !== undefined || s.timed.lunar !== undefined)
          return {
            frames: 0,
            failed:
              'Nilou cannot use Charged Attacks under Pirouette or Lunar Prayer',
          }
        ctx.hit(26, {
          path: ['charged', 'dmg1'],
          tag: 'charged',
          element: 'physical',
          applies: true,
          icd: 'normal',
          label: 'Charged Attack',
        })
        ctx.hit(27, {
          path: ['charged', 'dmg2'],
          tag: 'charged',
          element: 'physical',
          applies: true,
          icd: 'normal',
          label: 'Charged Attack',
        })
        return {
          frames: 43,
          framesInto: { normal: 42, dash: 27, jump: 27, swap: 27 },
        }
      case 'skill': {
        // Whirling Steps while in Pirouette (no cooldown: the Skill is ready in Pirouette)
        if (s.timed.pirouette !== undefined) return whirlingSteps(ctx, s)
        // Dance of Haftkarsvar (tap): 10 s Pirouette, 18 s cooldown
        ctx.hit(16, {
          path: ['skill', 'skillDmg'],
          tag: 'skill',
          element: 'hydro',
          applies: true,
          icd: 'skill',
          label: 'Dance of Haftkarsvar',
        })
        s.step = 0
        arm(ctx, s.timed, 'pirouette', ctx.now + 10 * 60)
        return {
          cooldown: { key: 'skill', frames: 18 * 60 },
          frames: 22,
          framesInto: { normal: 19, skill: 19, dash: 17, jump: 17, swap: 21 },
        }
      }
      case 'burst':
        // Dance of Abzendegi (91), then Lingering Aeon 121 frames after the burst hit lands (91 + 121)
        ctx.hit(91, {
          path: ['burst', 'skillDmg'],
          tag: 'burst',
          element: 'hydro',
          applies: true,
          icd: 'none',
          label: 'Dance of Abzendegi',
        })
        // (gcsim: an enemy task from the hit, pushed back by enemy hitlag)
        ctx.at(91, (c2) =>
          c2.atEnemy(121, (c3) =>
            c3.hit(0, {
              path: ['burst', 'aeonDmg'],
              tag: 'burst',
              element: 'hydro',
              applies: true,
              icd: 'none',
              label: 'Lingering Aeon',
            })
          )
        )
        return {
          cooldown: { key: 'burst', frames: 18 * 60 },
          frames: 110,
          framesInto: { normal: 108, skill: 108, jump: 109, swap: 107 },
        }
      case 'dash':
        return { frames: 20, framesInto: { jump: 4 } }
      case 'jump':
        // the jump is longer after a dash
        return templateJump('girl', 'sword', previous, ctx)
      default:
        // no plunge in gcsim's Nilou
        return { frames: 30 }
    }
  },
  cooldownKey: (s: NilouState, action) =>
    action.kind === 'skill'
      ? s.timed.pirouette !== undefined
        ? undefined
        : 'skill'
      : action.kind === 'burst'
        ? 'burst'
        : undefined,
  // her Pirouette and Lunar Prayer end when she leaves the field; her step resets
  onSwapOut(_ctx, s: NilouState) {
    s.step = 0
    delete s.timed.pirouette
    delete s.timed.lunar
  },
  // C2: after Golden Chalice's Bounty, a Hydro hit lowers the enemy's Hydro RES by 35% for 10 s
  onHit(ctx, s: NilouState, hit) {
    // A1: a Bountiful Core bursting hits the player with Dendro: the party's EM +100 for 10 s
    // (gcsim's OnPlayerHit, while Golden Chalice's Bounty is up)
    if (
      hit.path[0] === 'reaction' &&
      hit.path[1] === 'bloom' &&
      hit.label === 'Bloom (Bountiful Core)'
    )
      ctx.buff('Nilou', ['Nilou', 'a1AfterHit'], 'on', 0, 600, {
        hitlag: 'recipient',
      })
    // the Tranquility Aura and reactions deal no damage: C2 needs a damaging hit
    if (
      !hit.path[0].startsWith('_') &&
      hit.element === 'hydro' &&
      s.timed.bounty !== undefined &&
      ctx.constellation('Nilou') >= 2
    )
      ctx.buff('Nilou', ['Nilou', 'c2Hydro'], 'hydro', 0, 10 * 60, {
        hitlag: 'enemy',
      })
    // C2: Bloom or Lunar-Bloom DMG under the Bounty lowers the enemy's Dendro RES by 35% for 10 s
    if (
      hit.path[0] === 'reaction' &&
      (hit.path[1] === 'bloom' || hit.path[1] === 'lunarBloom') &&
      s.timed.bounty !== undefined &&
      ctx.constellation('Nilou') >= 2
    )
      ctx.buff('Nilou', ['Nilou', 'c2Dendro'], 'dendro', 0, 10 * 60, {
        hitlag: 'enemy',
      })
  },
})
