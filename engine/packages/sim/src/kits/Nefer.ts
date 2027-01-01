import type { SimContext } from '../types'
import { defineKit } from '../types'
import {
  type NormalHit,
  normalString,
  pausedBy,
  templateJump,
  triggeredHitlag,
} from './common'

/*
 * Nefer. Action frames: the frame count by caramielle
 * (docs.google.com/spreadsheets/d/1JMqNGKIXK8KM_rpP3eu8lYFnjYbIuX45f_QqxSBsTYY, video
 * youtu.be/QeYtpxgiZeo), which gcsim's open pull request 3285 also uses; its rows are checked
 * against the video's own frame counter where they disagree with each other. Talent numbers and
 * rules: the in-game text. Hit pauses: the game files.
 * Not modelled: A4 (extra Verdant Dew from Slither, its base amount is not given in-game).
 */

const neferNormals: NormalHit[] = [
  {
    hitmarks: [10],
    hitlag: [3],
    toNormal: 15,
    toCharged: 20,
    toAbil: 10,
    frames: 33,
  },
  {
    hitmarks: [8],
    hitlag: [3],
    toNormal: 19,
    toCharged: 18,
    toAbil: 8,
    frames: 34,
  },
  // N3: two hits (both on the sheet's node 2)
  {
    hitmarks: [10, 26],
    hitlag: [2, 2],
    toNormal: 48,
    toCharged: 40,
    toAbil: 26,
    frames: 50,
  },
  {
    hitmarks: [22],
    hitlag: [3],
    toNormal: 51,
    toCharged: 51,
    toAbil: 22,
    frames: 63,
  },
]
// (N3's two hits share the sheet's node 2: the game lists it as one ×2 multiplier)
const normalNode = (i: number, _j: number) => (i < 3 ? i : 3)

const SHADOW = 540
const PERFORMANCES = 3
const SEED_WINDOW = 900
/** As seen in the frame count's video: twice a Dendro Core's */
const SEED_LIFE = 720
const SEED_CAP = 5

/** Every Charged Attack starts with it; the strings' cancels above and the Burst's leave it out */
const WINDUP = 20
/** As long as she can hold it (Slither) for a Dew to come */
const LONGEST_HOLD = 150
const DEW_SPENT = WINDUP + 9
const NEFER_1 = WINDUP + 10
const NEFER_1_PAUSE = 4
/** What follows her first hit, later by its pause */
const SHADE_1 = WINDUP + 25 + NEFER_1_PAUSE
const SHADE_2 = WINDUP + 33 + NEFER_1_PAUSE
const NEFER_2 = WINDUP + 57 + NEFER_1_PAUSE
const NEFER_2_PAUSE = 5
const PERFORMANCE_END = WINDUP + 105 + NEFER_1_PAUSE + NEFER_2_PAUSE

interface NeferState {
  inShadow: boolean
  shadowEnd: number
  shadowToken: number
  c4ResToken: number
  performances: number
  /** Changes when she does something else: what is left of a Phantasm Performance is lost */
  performing: number
  seedEnd: number
  seeds: number[]
  veils: number[]
}

const activeSeeds = (s: NeferState, now: number) =>
  s.seeds.filter((end) => end > now)

function addSeeds(s: NeferState, now: number, n: number) {
  if (n <= 0) return
  const seeds = activeSeeds(s, now)
  for (let i = 0; i < n; i++) seeds.push(now + SEED_LIFE)
  s.seeds = seeds.slice(-SEED_CAP)
}

const activeVeils = (s: NeferState, now: number) =>
  s.veils.filter((end) => end > now)

function addVeils(c: SimContext, s: NeferState, n: number) {
  if (n <= 0) return
  const c2 = c.constellation('Nefer') >= 2
  const cap = c2 ? 5 : 3
  const life = c2 ? 840 : 540
  const veils = activeVeils(s, c.now)
  for (let i = 0; i < n; i++) veils.push(c.now + life)
  const reachedCap = veils.length >= cap
  s.veils = veils.slice(-cap)
  if (reachedCap && c.moonsign >= 2)
    c.buff('Nefer', ['Nefer', 'a1MaxVeilEm'], 'on', 0, 480, {
      hitlag: 'recipient',
    })
  syncVeils(c, s)
}

function endShadow(ctx: SimContext, s: NeferState) {
  if (!s.inShadow) return
  s.inShadow = false
  s.shadowEnd = -1
  ++s.shadowToken
  if (ctx.constellation('Nefer') >= 4) {
    ctx.endDewBoost()
    const resToken = ++s.c4ResToken
    ctx.at(270, (c) => {
      if (s.c4ResToken === resToken)
        c.state('Nefer', ['Nefer', 'c4ShadowDance'], '')
    })
  }
}

/** The Veil count as the sheet's condition, until the next stack expires */
function syncVeils(c: SimContext, s: NeferState) {
  const veils = activeVeils(s, c.now)
  s.veils = veils
  c.state(
    'Nefer',
    ['Nefer', 'a1VeilStacks'],
    veils.length ? `${veils.length}` : ''
  )
  const next = Math.min(...veils)
  if (Number.isFinite(next)) c.at(next - c.now, (c2) => syncVeils(c2, s))
}

function absorbSeeds(c: SimContext, s: NeferState) {
  const seeds = activeSeeds(s, c.now).length
  s.seeds = []
  addVeils(c, s, seeds)
}

/** A direct Lunar-Bloom hit of Phantasm Performance (no element application) */
function lunar(c: SimContext, delay: number, path: string[], label: string) {
  c.hit(delay, {
    path,
    tag: 'other',
    element: 'dendro',
    applies: false,
    icd: 'none',
    label: `${label} (Lunar-Bloom)`,
  })
}

const inShadowDance = (s: NeferState, t: number) =>
  s.inShadow && t < s.shadowEnd && s.performances < PERFORMANCES

/** Whether a Charged Attack now is a Phantasm Performance: its Dew may still come as she winds up */
const performsNow = (s: NeferState, ctx: SimContext) =>
  inShadowDance(s, ctx.now) && ctx.dewWait <= WINDUP

export const kit = defineKit({
  characterKey: 'Nefer',
  element: 'dendro',
  source:
    "caramielle's frame count (as gcsim PR 3285), in-game text and game files",
  // Moonsign Benediction: +1 to the party's Moonsign
  moonsign: 1,
  simOnlyBuffs: () => [
    ['Nefer', 'a1VeilStacks'],
    ['Nefer', 'a1MaxVeilEm'],
    ['Nefer', 'burstVeilsAbsorbed'],
    ['Nefer', 'c4ShadowDance'],
  ],
  charges: () => ({ skill: 2 }),
  init: (): NeferState => ({
    inShadow: false,
    shadowEnd: -1,
    shadowToken: 0,
    c4ResToken: 0,
    performances: 0,
    performing: 0,
    seedEnd: -1,
    seeds: [],
    veils: [],
  }),
  onStart(c) {
    c.note(
      'Nefer: Seeds of Deceit are one per Lunar-Bloom in the 15 s after her skill; A4 (Slither Dew) is not modelled.'
    )
  },
  onSwapOut(ctx, s: NeferState) {
    ++s.performing
    endShadow(ctx, s)
  },
  onHit(c, s: NeferState, hit) {
    if (
      hit.path[0] === '_reaction' &&
      hit.path[1] === 'lunarBloom' &&
      c.now < s.seedEnd &&
      c.moonsign >= 2
    )
      addSeeds(s, c.now, 1)
  },
  variant(ctx, s: NeferState, action) {
    return action.kind === 'charged' && performsNow(s, ctx)
      ? {
          key: 'phantasm',
          label: 'Phantasm Performance',
          mode: 'Shadow Dance',
        }
      : undefined
  },
  staminaCost(ctx, s: NeferState, action) {
    if (action.kind !== 'charged' || !inShadowDance(s, ctx.now))
      return undefined
    return performsNow(s, ctx) ? 0 : 25
  },
  // Out of Dew she holds her Charged Attack until the next one comes, while her Shadow Dance lasts
  actionReadyAt(ctx, s: NeferState, action) {
    if (action.kind !== 'charged' || !inShadowDance(s, ctx.now)) return ctx.now
    const hold = Math.max(0, ctx.dewWait - WINDUP)
    const ready = ctx.now + hold
    return hold <= LONGEST_HOLD && ready < s.shadowEnd ? ready : ctx.now
  },
  act(ctx, s: NeferState, action, previous) {
    const c = ctx.constellation('Nefer')
    const performs = performsNow(s, ctx)
    const performing = ++s.performing
    switch (action.kind) {
      case 'normal':
        return normalString(
          neferNormals,
          action.count ?? 1,
          (i, d, j) =>
            ctx.hit(d, {
              path: ['normal', `${normalNode(i, j)}`],
              tag: 'normal',
              element: 'dendro',
              applies: true,
              icd: 'normal',
              label: `N${i + 1}${i === 2 ? ` (${j + 1})` : ''}`,
            }),
          ctx
        )
      case 'skill': {
        ctx.hit(24, {
          path: ['skill', 'skillDmg'],
          tag: 'skill',
          element: 'dendro',
          applies: true,
          icd: 'skill',
          label: 'Senet Strategy',
        })
        s.inShadow = true
        s.shadowEnd = ctx.now + SHADOW
        const shadowToken = ++s.shadowToken
        s.performances = 0
        s.seedEnd = ctx.now + SEED_WINDOW
        if (ctx.moonsign >= 2)
          addSeeds(s, ctx.now, ctx.suppressCores(SEED_WINDOW))
        if (c >= 2) addVeils(ctx, s, 2)
        if (c >= 4) {
          ++s.c4ResToken
          ctx.state('Nefer', ['Nefer', 'c4ShadowDance'], 'on')
          ctx.endDewBoost()
          ctx.boostDew(SHADOW, 1.25)
        }
        ctx.at(SHADOW, (c2) => {
          if (s.shadowToken === shadowToken) endShadow(c2, s)
        })
        return {
          frames: 38,
          framesInto: {
            normal: 26,
            charged: 29,
            skill: 71,
            burst: 26,
            dash: 38,
            jump: 38,
            swap: 25,
            walk: 34,
          },
          cooldown: { key: 'skill', frames: 540, delay: 22 },
        }
      }
      case 'charged': {
        if (performs) {
          s.performances++
          ctx.at(DEW_SPENT, (c2) => {
            c2.consumeDew(1)
            absorbSeeds(c2, s)
          })
          ctx.hit(NEFER_1, {
            path: ['skill', 'nefer1Dmg'],
            tag: 'charged',
            element: 'dendro',
            applies: true,
            icd: 'charged',
            label: 'Phantasm Performance (Nefer 1)',
          })
          for (const [at, node, label] of [
            [SHADE_1, 'shade1Dmg', 'Shade 1'],
            [SHADE_2, 'shade2Dmg', 'Shade 2'],
            [NEFER_2, 'shade3Dmg', 'Shade 3'],
          ] as const)
            lunar(ctx, at, ['skill', node], `Phantasm Performance (${label})`)
          // A cancel loses her second hit and C6's last one, not the shades'
          ctx.at(NEFER_2, (c2) => {
            if (s.performing !== performing) return
            const label = 'Phantasm Performance (Nefer 2)'
            if (c >= 6) {
              lunar(c2, 0, ['skill', 'nefer2Dmg'], label)
              lunar(
                c2,
                PERFORMANCE_END - NEFER_2,
                ['constellation6', 'dmg'],
                'Phantasm Performance end (C6)'
              )
            } else
              c2.hit(0, {
                path: ['skill', 'nefer2Dmg'],
                tag: 'charged',
                element: 'dendro',
                applies: true,
                icd: 'charged',
                label,
              })
            triggeredHitlag(c2, 'Nefer', 0, NEFER_2_PAUSE, 'Melee hitlag')
          })
          if (s.performances >= PERFORMANCES) {
            const token = s.shadowToken
            ctx.at(NEFER_1, (c2) => {
              if (s.shadowToken === token) endShadow(c2, s)
            })
          }
          // Only a dash or a jump gives up C6's Lunar-Bloom second hit
          const leaves = c >= 6 ? NEFER_2 - NEFER_1_PAUSE : NEFER_1
          return pausedBy(
            ctx,
            {
              frames: WINDUP + 105,
              framesInto: {
                normal: WINDUP + 69,
                charged: WINDUP + 64,
                skill: leaves,
                burst: leaves,
                dash: NEFER_1,
                jump: NEFER_1,
                swap: leaves,
              },
            },
            { hitmarks: [NEFER_1], hitlag: [NEFER_1_PAUSE] }
          )
        }
        ctx.at(WINDUP + 24, (c2) => absorbSeeds(c2, s))
        ctx.hit(WINDUP + 24, {
          path: ['charged', 'dmg'],
          tag: 'charged',
          element: 'dendro',
          applies: true,
          icd: 'none',
          label: 'Charged Attack',
        })
        return pausedBy(
          ctx,
          {
            frames: WINDUP + 71,
            framesInto: {
              normal: WINDUP + 29,
              charged: WINDUP + 28,
              skill: WINDUP + 28,
              burst: WINDUP + 28,
              dash: WINDUP + 28,
              jump: WINDUP + 28,
              swap: WINDUP + 28,
            },
          },
          { hitmarks: [WINDUP + 24], hitlag: [5] }
        )
      }
      case 'burst': {
        // Consumes every Veil for its DMG bonus
        const veils = activeVeils(s, ctx.now).length
        s.veils = []
        syncVeils(ctx, s)
        const states = veils
          ? [
              {
                owner: 'Nefer' as const,
                path: ['Nefer', 'burstVeilsAbsorbed'],
                value: `${veils}`,
              },
            ]
          : undefined
        for (const [d, node, label] of [
          [101, 'hit1', 'Sacred Vow (1)'],
          [145, 'hit2', 'Sacred Vow (2)'],
        ] as const)
          ctx.hit(d, {
            path: ['burst', node],
            tag: 'burst',
            element: 'dendro',
            applies: true,
            durability: 25,
            icd: 'burst',
            label,
            states,
          })
        return {
          frames: 120,
          framesInto: {
            normal: 119,
            charged: (performs ? 124 : 130) - WINDUP,
            skill: 119,
            jump: 119,
            swap: 118,
          },
          cooldown: { key: 'burst', frames: 900 },
        }
      }
      case 'dash':
        return { frames: 22, framesInto: { jump: 3 } }
      case 'jump':
        return templateJump('lady', 'catalyst', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
})
