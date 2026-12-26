import type { ActionResult, SimContext, SimHit } from '../types'
import { defineKit } from '../types'
import {
  GCSIM,
  type NormalHit,
  normalString,
  particleMarker,
  pausedBy,
  rotationBuffsOf,
  templateJump,
  triggeredHitlag,
} from './common'

/* Adapted from gcsim (https://github.com/genshinsim/gcsim, AGPLv3), internal/characters/wriothesley, main as of 2026-11-10. */

/*
 * The Revelation (There Shall Be an Unveiling for Injustice) follows upstream gcsim b107b5d (the
 * pinned kqmsim has none of it): in a Polestar Field (Stellar-Conduct radiance) Chilling
 * Penalty's N3 / N5 become Stellar-Conduct DMG (60% / 80%; C2 at 5 Edict stacks: 90% / 120%),
 * and below 60% HP the charged attack is Luster: Vaulting Fist (Stellar-Conduct DMG, heals 30%
 * Max HP, 2 s ICD), with C1's 5 s cross bonuses and C6's extra 20% icicles. Outside radiance, C2 at
 * 5 Edict stacks makes Chilling Penalty's normals deal 125% and charged attacks 130% (the sheet).
 * HP thresholds need health tracking (A1's Rebuke and Luster are skipped without it).
 *
 * From the game files: a Gracious Rebuke stays until it is used, even above 60% HP again; there is
 * none in a Polestar Field; the Edict stacks end with Icefang Rush (a swap too).
 */

// Hitlag per hit: gcsim's halt frames plus its default defense halt (defhalt=true: +3.6 frames on
// normals, which can be defense-halted), rounded up as gcsim applies it
const wrioNormals: NormalHit[] = [
  {
    hitmarks: [12],
    hitlag: [4],
    toNormal: 14,
    toCharged: 23,
    toAbil: 12,
    frames: 27,
  },
  {
    hitmarks: [10],
    hitlag: [4],
    toNormal: 13,
    toCharged: 20,
    toAbil: 10,
    frames: 25,
  },
  {
    hitmarks: [18],
    hitlag: [6],
    toNormal: 24,
    toCharged: 19,
    toAbil: 18,
    frames: 41,
  },
  {
    hitmarks: [25, 35],
    hitlag: [4, 4],
    toNormal: 41,
    toCharged: 41,
    toAbil: 35,
    frames: 56,
  },
  {
    hitmarks: [39],
    hitlag: [8],
    toNormal: 59,
    toCharged: 39,
    toAbil: 39,
    frames: 57,
  },
]

/** Icefang Rush: 10 s, from a frame in (C1 extends it by 4 s, once per cast), every 16 s */
const SKILL_DURATION = 601
const SKILL_CD = 960
const C1_EXTENSION = 240
/** Chilling Penalty: a drain at most every 6 frames, and each drain is a Prosecution Edict stack */
const DRAIN_ICD = 6
const EDICT_MAX = 5
/** C1 (Revelation): its +50% lasts 5 s */
const C1_BONUS = 300

/** Every frame here is his own clock's, which his hitlag holds: the last one a state is active */
interface WriothesleyState {
  /** Icefang Rush (the enhanced normal attacks) and its Prosecution Edict stacks */
  skillEnd: number
  edictStacks: number
  /** Chilling Penalty's drain ICD */
  drainIcd: number
  /** C1's extension of Icefang Rush has been used this cast */
  c1Extended: boolean
  /** A Gracious Rebuke: the next Charged Attack is a Rebuke */
  rebuke: boolean
  /** Its 5 s ICD (C1: 2.5 s), from the Rebuke's hit */
  rebukeIcd: number
  /** Revelation: Luster's 2 s heal ICD */
  lusterHealIcd: number
  /** C1 (Revelation): the next Stellar N5 within 5 s of a Luster hit deals +50% */
  c1LusterUntil: number
  /** C1 (Revelation): the next Luster within 5 s of a Stellar N5 hit deals +50% */
  c15HitUntil: number
  /** The particle ICD (2 s) */
  particleUntil: number
  /** C4 (outside radiance): an overflowing heal's ATK SPD, his own (on field) or the party's */
  c4SelfUntil: number
  c4TeamUntil: number
  /** The Normal Attack a string goes on from after a dash or Icefang Rush */
  savedNormal: number
}

/** His hits that make a particle (gcsim's particleCB), by the ER sheet's option they are */
const PARTICLE_HITS: Record<string, string> = {
  'passive1.hit3': 'NA during skill',
  'passive1.hit5': 'NA during skill',
  'constellation6.hit5': 'NA during skill',
  'charged.rebukeDmg': 'Vaulting Fist',
  'constellation6.icicleDmg': 'Vaulting Fist',
}

/** His own clock */
const clock = (c: SimContext) => c.characterFrame('Wriothesley')
/** Chilling Penalty (Icefang Rush) is on */
const penalty = (ctx: SimContext, s: WriothesleyState) =>
  clock(ctx) <= s.skillEnd

const EDICT_PATH = ['Wriothesley', 'a4EdictStacks']
/** The Prosecution Edict stacks' ATK (and C2's bonuses), as long as Chilling Penalty */
const edictWindow = (ctx: SimContext, s: WriothesleyState) =>
  ctx.buff(
    'Wriothesley',
    EDICT_PATH,
    String(s.edictStacks),
    0,
    s.skillEnd + 1 - clock(ctx),
    { hitlag: 'recipient' }
  )
function gainEdict(ctx: SimContext, s: WriothesleyState) {
  s.edictStacks = Math.min(EDICT_MAX, s.edictStacks + 1)
  edictWindow(ctx, s)
}

/** C1: Chilling Penalty is extended by 4 s (once per cast), and its Edict stacks with it */
function extendPenalty(ctx: SimContext, s: WriothesleyState) {
  if (s.c1Extended || !penalty(ctx, s)) return
  s.c1Extended = true
  s.skillEnd += C1_EXTENSION
  // (a lone '1' window would be counted as a second stack by the engine's stack rule)
  if (s.edictStacks > 1) edictWindow(ctx, s)
}

/** Radiance: Stellar-Conduct (in a Polestar Field) */
const stellar = (ctx: { radiance?: string }) => ctx.radiance === 'conduct'
const RADIANCE = {
  owner: 'Wriothesley' as const,
  path: ['Wriothesley', 'lockStellarRadianceSc'],
  value: 'on',
}
/** C1's +50% (Revelation) for one hit and C6's icicle of it */
const bonus = (path: 'c1Luster' | 'c15Hit', on: boolean) => ({
  owner: 'Wriothesley' as const,
  path: ['Wriothesley', path],
  value: on ? 'on' : '',
})

/**
 * Normal attack hit `i` as it lands. Icefang Rush's enhancement (HP above 50%) and radiance's
 * Stellar N3 / N5 are decided then (gcsim attack.go: at the hitmark)
 */
function repellingFist(ctx: SimContext, s: WriothesleyState, i: number) {
  const c = ctx.constellation('Wriothesley')
  const enhanced = penalty(ctx, s) && (ctx.hpRatio('Wriothesley') ?? 1) > 0.5
  // Revelation: in Stellar-Conduct radiance, N3 / N5 become Stellar-Conduct DMG
  if (enhanced && stellar(ctx) && (i === 2 || i === 4)) {
    const n5 = i === 4
    const c1Luster = n5 && c >= 1 && clock(ctx) <= s.c1LusterUntil
    if (c1Luster) s.c1LusterUntil = -1
    const states = [RADIANCE, bonus('c1Luster', c1Luster)]
    ctx.hit(0, {
      path: ['passive1', n5 ? 'hit5' : 'hit3'],
      tag: 'directStellarConduct',
      element: 'cryo',
      applies: false,
      label: `Repelling Fist ${i + 1} (Stellar-Conduct)`,
      states,
    })
    if (n5) {
      // C6: an icicle of 20% of its DMG
      if (c >= 6)
        ctx.hit(0, {
          path: ['constellation6', 'hit5'],
          tag: 'directStellarConduct',
          element: 'cryo',
          applies: false,
          label: 'Repelling Fist 5 (C6, Stellar-Conduct)',
          states,
        })
      // C1 (Revelation): a Luster within 5 s deals +50% (instead of a Rebuke)
      if (c >= 1) s.c15HitUntil = clock(ctx) + C1_BONUS
    }
    return
  }
  // C1: the fifth hit of a Repelling Fist during Icefang Rush makes a Gracious Rebuke
  if (i === 4 && enhanced && c >= 1 && clock(ctx) > s.rebukeIcd) s.rebuke = true
  ctx.hit(0, {
    path: enhanced ? ['skill', `enhanced_${i}`] : ['normal', `${i}`],
    tag: 'normal',
    element: 'cryo',
    applies: true,
    icd: 'normal',
    label: enhanced ? `Repelling Fist ${i + 1}` : `N${i + 1}`,
  })
}

const lowHp = (ctx: SimContext) => (ctx.hpRatio('Wriothesley') ?? 1) < 0.6

/** A1: a Gracious Rebuke as his HP is below 60% (C1: or from the fifth Repelling Fist) */
function gainRebuke(ctx: SimContext, s: WriothesleyState) {
  if (!stellar(ctx) && lowHp(ctx) && clock(ctx) > s.rebukeIcd) s.rebuke = true
}
const rebukeReady = (ctx: SimContext, s: WriothesleyState) =>
  !stellar(ctx) && (s.rebuke || (lowHp(ctx) && clock(ctx) > s.rebukeIcd))

/** Rebuke or Luster: Vaulting Fist, not a plain Charged Attack */
const enhancedCharge = (ctx: SimContext, s: WriothesleyState) =>
  (stellar(ctx) && lowHp(ctx)) || rebukeReady(ctx, s)

export const kit = defineKit({
  characterKey: 'Wriothesley',
  element: 'cryo',
  source: `${GCSIM}/wriothesley`,
  chargeFollows: 'normal',
  simOnlyBuffs: rotationBuffsOf('Wriothesley', { c1Luster: 1 }),
  init: (): WriothesleyState => ({
    skillEnd: -1,
    edictStacks: 0,
    drainIcd: -1,
    c1Extended: false,
    rebuke: false,
    rebukeIcd: -1,
    lusterHealIcd: -1,
    c1LusterUntil: -1,
    c15HitUntil: -1,
    particleUntil: -1,
    c4SelfUntil: -1,
    c4TeamUntil: -1,
    savedNormal: 0,
  }),
  onStart(ctx) {
    // Revelation is unlocked (gcsim's default)
    ctx.state('Wriothesley', ['Wriothesley', 'lockRevelation'], 'on')
  },
  onHit(ctx, s: WriothesleyState, hit) {
    if (stellar(ctx)) s.rebuke = false
    ctx.state(
      'Wriothesley',
      ['Wriothesley', 'lockStellarRadianceSc'],
      stellar(ctx) ? 'on' : ''
    )
    // a particle from a Repelling Fist (an Icefang Rush normal attack) or a Rebuke: Vaulting Fist,
    // once per 2 s (gcsim's particleCB: a status on his clock, still active on its expiry frame)
    if (hit.characterKey === 'Wriothesley') {
      const path = hit.path.join('.')
      const option = path.startsWith('skill.enhanced_')
        ? 'NA during skill'
        : PARTICLE_HITS[path]
      if (option && clock(ctx) > s.particleUntil) {
        s.particleUntil = clock(ctx) + 120
        particleMarker(ctx, 0, 'Wriothesley particle', option)
      }
    }
    // Chilling Penalty: Repelling Fists (their Stellar N3 / N5 too) drain HP
    const repelling =
      hit.path[0] === 'skill'
        ? hit.path[1]?.startsWith('enhanced_')
        : hit.path[0] === 'passive1' &&
          (hit.path[1] === 'hit3' || hit.path[1] === 'hit5')
    if (
      hit.characterKey !== 'Wriothesley' ||
      !repelling ||
      !penalty(ctx, s) ||
      clock(ctx) <= s.drainIcd
    )
      return
    s.drainIcd = clock(ctx) + DRAIN_ICD
    // Damage is resolved before Chilling Penalty drains HP and grants its next Edict.
    hit.states = [
      ...(hit.states ?? []),
      {
        owner: 'Wriothesley',
        path: EDICT_PATH,
        value: String(s.edictStacks),
      },
    ]
    gainEdict(ctx, s)
    ctx.drainHp('Wriothesley', 0.045)
  },
  // C4: in radiance (dump: _Is_In_StarSCMode) +20% ATK SPD for him and +10% for the others, no
  // heal needed; outside it, an overflowing heal gives +20% for 4 s on field or the party +10% for
  // 6 s off field, which do not stack
  normalAttackSpeed(ctx, s: WriothesleyState, attacker) {
    if (ctx.constellation('Wriothesley') < 4) return 0
    if (stellar(ctx)) return attacker === 'Wriothesley' ? 0.2 : 0.1
    if (attacker === 'Wriothesley' && clock(ctx) <= s.c4SelfUntil) return 0.2
    return clock(ctx) <= s.c4TeamUntil ? 0.1 : 0
  },
  onHpChange(ctx, s: WriothesleyState, change) {
    if (change.characterKey !== 'Wriothesley') return
    gainRebuke(ctx, s)
    if (
      change.kind === 'heal' &&
      change.overheal > 0 &&
      ctx.constellation('Wriothesley') >= 4 &&
      !stellar(ctx)
    ) {
      const onField = ctx.onField === 'Wriothesley'
      s.c4SelfUntil = onField ? clock(ctx) + 240 : -1
      s.c4TeamUntil = onField ? -1 : clock(ctx) + 360
    }
    if (ctx.onField !== 'Wriothesley' || change.amount <= 0 || !penalty(ctx, s))
      return
    if (change.kind === 'drain' && change.source === 'Wriothesley') return
    gainEdict(ctx, s)
  },
  // (without tracked HP nothing tells a Rebuke from a plain one: free, so it never waits wrongly)
  staminaCost: (ctx, s: WriothesleyState, action) =>
    action.kind === 'charged' &&
    (ctx.hpRatio('Wriothesley') === undefined || enhancedCharge(ctx, s))
      ? 0
      : undefined,
  act(ctx, s: WriothesleyState, action, previous) {
    const c = ctx.constellation('Wriothesley')
    // the string isn't reset for a short time by a dash or Icefang Rush (gcsim: used right after a
    // Normal Attack or Icefang Rush)
    if (
      (action.kind === 'dash' || action.kind === 'skill') &&
      previous?.kind !== 'normal' &&
      previous?.kind !== 'skill'
    )
      s.savedNormal = 0
    switch (action.kind) {
      case 'normal': {
        if (
          (previous?.kind === 'dash' || previous?.kind === 'skill') &&
          !action.from
        )
          ctx.normalSequence(wrioNormals.length, s.savedNormal)
        const result = normalString(
          wrioNormals,
          action.count ?? 1,
          (i, d) => ctx.at(d, (at) => repellingFist(at, s, i)),
          ctx
        )
        s.savedNormal = ctx.normalSequence(wrioNormals.length, 0)
        return result
      }
      case 'charged': {
        const luster = stellar(ctx) && lowHp(ctx)
        const rebuke = rebukeReady(ctx, s)
        const blow = (hit: Partial<SimHit> & Pick<SimHit, 'path' | 'label'>) =>
          ctx.hit(19, {
            tag: 'charged',
            element: 'cryo',
            applies: true,
            icd: 'none',
            blunt: true,
            poiseDamage: 110,
            ...hit,
          })
        if (luster) {
          // Revelation (A1, radiance): below 60% HP, Luster: Vaulting Fist (Stellar-Conduct DMG);
          // C6 adds an icicle of 20% of its DMG
          const c15 = c >= 1 && clock(ctx) + 19 <= s.c15HitUntil
          if (c15) s.c15HitUntil = -1
          const stellarHit = {
            tag: 'directStellarConduct' as const,
            applies: false,
            states: [RADIANCE, bonus('c15Hit', c15)],
          }
          blow({
            ...stellarHit,
            path: ['passive1', 'lusterDmg'],
            label: 'Luster: Vaulting Fist (Stellar-Conduct)',
          })
          if (c >= 6)
            blow({
              ...stellarHit,
              path: ['constellation6', 'lusterDmg'],
              label: 'Luster: Vaulting Fist (C6, Stellar-Conduct)',
            })
          ctx.at(19, (c2) => {
            // the heal (30% Max HP, 2 s ICD)
            if (clock(c2) > s.lusterHealIcd) {
              s.lusterHealIcd = clock(c2) + 120
              c2.healPercent('Wriothesley', 0.3, ['Wriothesley'])
            }
            // C1 (Revelation): the next Stellar N5 within 5 s deals +50%
            if (c >= 1) {
              s.c1LusterUntil = clock(c2) + C1_BONUS
              extendPenalty(c2, s)
            }
          })
        } else if (rebuke) {
          // Rebuke: Vaulting Fist (+50% DMG; C1: +200%, in the sheet's rebukeDmg): it heals 30%
          // Max HP (C4: 50%); C6 adds an icicle of its base DMG
          s.rebuke = false
          blow({
            path: ['charged', 'rebukeDmg'],
            label: `Rebuke: Vaulting Fist${c >= 1 ? ' (C1)' : ''}`,
          })
          if (c >= 6)
            blow({
              path: ['constellation6', 'icicleDmg'],
              label: 'Rebuke icicle (C6)',
            })
          ctx.at(19, (c2) => {
            const icd = c >= 1 ? 150 : 300
            s.rebukeIcd = clock(c2) + icd
            c2.atCharacter('Wriothesley', icd + 1, (c3) => gainRebuke(c3, s))
            c2.healPercent('Wriothesley', c >= 4 ? 0.5 : 0.3, ['Wriothesley'])
            if (c >= 1) extendPenalty(c2, s)
          })
        } else blow({ path: ['charged', 'dmg'], label: 'Charged Attack' })
        // (a plain one halts 0.09 s, a Rebuke or Luster 0.12 s)
        return pausedBy(
          ctx,
          {
            frames: 51,
            framesInto: {
              normal: 52,
              charged: 52,
              skill: 52,
              burst: 52,
              dash: 19,
              jump: 19,
              swap: 49,
            },
          },
          { hitmarks: [19], hitlag: [luster || rebuke ? 7 : 6] }
        )
      }
      case 'skill': {
        // Icefang Rush: no damage of its own; it enhances the normal attacks, and the Prosecution
        // Edict stacks start over
        s.skillEnd = clock(ctx) + SKILL_DURATION
        s.edictStacks = 0
        ctx.state('Wriothesley', EDICT_PATH, '')
        s.c1Extended = false
        const result: ActionResult = {
          frames: 29,
          framesInto: {
            normal: 15,
            charged: 29,
            skill: 29,
            burst: 5,
            dash: 21,
            jump: 20,
            swap: 19,
          },
          cooldown: { key: 'skill', frames: SKILL_CD, delay: 1 },
        }
        return result
      }
      case 'burst': {
        // Darkgold Wolfbite: 5 hits, then the Surging Blade (no Durability); all with his stats at
        // the cast (gcsim's one snapshot)
        for (const d of [99, 104, 109, 114, 119])
          ctx.hit(d, {
            path: ['burst', 'skillDmg'],
            tag: 'burst',
            element: 'cryo',
            applies: true,
            icd: 'burst',
            label: 'Darkgold Wolfbite',
            snapshotDelay: 0,
          })
        const cast = { snapshotT: ctx.now, snapshotOnField: ctx.onField }
        ctx.atCharacter('Wriothesley', 160, (c2) => {
          c2.hit(0, {
            path: ['burst', 'bladeDmg'],
            tag: 'burst',
            element: 'cryo',
            applies: false,
            icd: 'none',
            label: 'Surging Blade',
            ...cast,
          })
          triggeredHitlag(c2, 'Wriothesley', 0, 2, 'Surging Blade hitlag')
        })
        return {
          cooldown: { key: 'burst', frames: 15 * 60 },
          frames: 133,
          framesInto: {
            normal: 133,
            charged: 133,
            skill: 133,
            burst: 133,
            dash: 133,
            jump: 133,
            swap: 94,
          },
        }
      }
      case 'plunge':
        // gcsim's Low Plunge (collision off, its default); the High Plunge needs Xianyun's
        // airborne state, which the rotation text can't give
        ctx.hit(44, {
          path: ['plunging', 'low'],
          tag: 'plunge',
          element: 'cryo',
          applies: true,
          icd: 'none',
          label: 'Low Plunge',
        })
        return {
          frames: 75,
          framesInto: {
            normal: 62,
            charged: 75,
            skill: 63,
            burst: 64,
            dash: 44,
            jump: 75,
            swap: 49,
          },
        }
      case 'dash':
        // Male body (gcsim's template): 19 frames, 3 to a jump
        return { frames: 19, framesInto: { jump: 3 } }
      case 'jump':
        // Male body: 28 frames, 37 after a dash
        return templateJump('male', 'catalyst', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
  onSwapOut(ctx, s: WriothesleyState) {
    s.skillEnd = -1
    s.edictStacks = 0
    ctx.state('Wriothesley', EDICT_PATH, '')
  },
})
