import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats, getCharStat } from '@genshin-optimizer/gi/stats'
import { betaKits, ENLIGHTENED_TYPES, partyHasAccord } from '../enlightened'
import type { HitTag, SimContext, SimHit } from '../types'
import { defineKit } from '../types'
import {
  GCSIM,
  type NormalHit,
  normalString,
  particleMarker,
  templateJump,
  warnHeldPress,
} from './common'

/*
 * 7.4 beta kit (gachabase beta_7.3.50): no reference sim has it yet. Frames are Shenhe's from gcsim
 * (https://github.com/genshinsim/gcsim, AGPLv3, internal/characters/shenhe: a Liyue 5★ polearm
 * support, lady body), with Lohen's three-hit N3 (kqmsim) for her N3 and Escoffier's low plunge
 * (gcsim). The Enigma rules follow the beta text (CHS); what it leaves open is assumed here:
 * - a realm (Skill or Burst) lasts the Skill's 20 s and follows the active character (always in
 *   range); the Skill makes its first Enigma as it appears, then one every interval, and at most
 *   one waits to manifest (ENIGMA_CAP); a Skill recast restarts the timer, the Burst keeps it
 * - Arbored Zithersong: its own Enigma every 3.4 s from the Burst (the first one interval in)
 * - a manifestation lands one frame after the hit that triggered it (that hit takes none of its
 *   effects), applies 1U Hydro; Enigma hits never trigger a Mountain Pavilion
 * - Cleansing: each gain refreshes the 20 s of the member's stacks; one stack per hit (one target)
 * Element applications and particles follow the game's attack data: her Skill's and Burst's own
 * hits apply 1U with no ICD and each drop her 5 particles, one drop per 12 s between them; the
 * Vista triggers and the Enigma manifestations (no DMG) share one gadget group, one application
 * per 1.5 s (Pingmo_GadgetAttack)
 */

const p = allStats.char.skillParam.Pingmo
const sec = (s: number) => Math.round(s * 60)
const REALM = sec(p.skill[1][0])
const ENIGMA_INTERVAL = p.skill[5][0]
const ZITHER_INTERVAL = p.burst[6][0]
const SKILL_CD = sec(p.skill[4][0])
const BURST_CD = sec(p.burst[4][0])
const PANORAMA = sec(p.passive2[1][0])
const C4_DURATION = sec(p.constellation4[1])
const C6_CRIT = sec(p.constellation6[1])
const C6_WINDOW = sec(p.constellation6[3])
// from the texts (no params): trigger CDs, A1, A4's window, Cleansing, C1, C6's hit count
const LOTUS_CD = 3
const PAVILION_CD = 4
const A1_STEP = 0.4
const A1_MAX = 2
const A4_WINDOW = sec(6)
const CLEANSING = sec(20)
const CLEANSING_MAX = 5
const C1_DURATION = sec(6)
const C6_HITS = 7
const ENIGMA_CAP = 1
const MANIFEST_DELAY = 1
const PARTICLE_CD = sec(12)
const SKILL_HIT = 4
const BURST_HIT = 78

const normals: NormalHit[] = [
  {
    hitmarks: [14],
    hitlag: [5],
    toNormal: 23,
    toCharged: 22,
    toAbil: 14,
    frames: 23,
  },
  {
    hitmarks: [17],
    hitlag: [5],
    toNormal: 17,
    toCharged: 29,
    toAbil: 17,
    frames: 29,
  },
  {
    hitmarks: [13, 24, 35],
    hitlag: [4, 4, 6],
    toNormal: 37,
    toCharged: 36,
    toAbil: 35,
    frames: 55,
  },
  {
    hitmarks: [18],
    hitlag: [5],
    toNormal: 25,
    toCharged: 27,
    toAbil: 18,
    frames: 27,
  },
  {
    hitmarks: [26],
    hitlag: [10],
    toNormal: 49,
    toCharged: 49,
    toAbil: 26,
    frames: 49,
  },
]

type Scenery = 'lotus' | 'pavilion' | 'zither'
const VISTA: Record<Scenery, { path: string; label: string }> = {
  lotus: { path: 'lotusDmg', label: 'Lake Lotus' },
  pavilion: { path: 'pavilionDmg', label: 'Mountain Pavilion' },
  zither: { path: 'zitherDmg', label: 'Arbored Zithersong' },
}
const VISTA_PATHS = new Set(Object.values(VISTA).map((v) => v.path))
const ACTIVE_TAGS: readonly HitTag[] = ['normal', 'charged', 'plunge']

interface State {
  /** Who gains Cleansing with Pingmo (Accord: Enlightened members; C2: everyone) */
  receivers: CharacterKey[]
  cleansing: Map<CharacterKey, { stacks: number; until: number }>
  /** A1 timings, in frames */
  enigmaEvery: number
  zitherEvery: number
  lotusCd: number
  pavilionCd: number
  realmEnd: number
  epiphanyEnd: number
  enigmaToken: number
  zitherToken: number
  enigmas: number
  lotusReady: number
  pavilionReady: number
  last: Record<Scenery, number>
  c1Until: Record<Scenery, number>
  c6Until: number
  c6Left: number
  particleReady: number
}

const cond = (path: string, value: string) => ({
  owner: 'Pingmo' as const,
  path: ['Pingmo', path],
  value,
})

function gain(c: SimContext, s: State, n: number) {
  for (const m of s.receivers) {
    const own = s.cleansing.get(m) ?? { stacks: 0, until: -1 }
    if (c.now >= own.until) own.stacks = 0
    own.stacks = Math.min(CLEANSING_MAX, own.stacks + n)
    own.until = c.now + CLEANSING
    s.cleansing.set(m, own)
  }
  if (c.constellation('Pingmo') >= 6)
    c.buff('Pingmo', ['Pingmo', 'c6Cleansing'], 'on', MANIFEST_DELAY, C6_CRIT)
}

function syncC1(c: SimContext, s: State) {
  const n = Object.values(s.c1Until).filter((t) => t > c.now).length
  c.state('Pingmo', ['Pingmo', 'c1Atk'], n ? `${n}` : '')
}

function manifest(c: SimContext, s: State, type: Scenery) {
  const t = c.now
  const cons = c.constellation('Pingmo')
  s.last[type] = t
  gain(c, s, 1)
  if (t < s.epiphanyEnd)
    c.hit(MANIFEST_DELAY, {
      characterKey: 'Pingmo',
      path: ['burst', VISTA[type].path],
      tag: 'burst',
      element: 'hydro',
      applies: true,
      icd: 'gadget',
      icdGroup: 'PingmoGadgetAttack',
      label: VISTA[type].label,
    })
  else
    c.hit(MANIFEST_DELAY, {
      characterKey: 'Pingmo',
      path: ['skill', 'dmg'],
      tag: 'other',
      element: 'hydro',
      applies: true,
      icd: 'gadget',
      icdGroup: 'PingmoGadgetAttack',
      damage: false,
      label: `${VISTA[type].label} (Hydro)`,
    })
  if (Object.values(s.last).every((at) => t - at <= A4_WINDOW))
    c.buff('Pingmo', ['Pingmo', 'a4Panorama'], 'on', MANIFEST_DELAY, PANORAMA)
  if (cons >= 4)
    c.buff(
      'Pingmo',
      ['Pingmo', 'c4Manifest'],
      'on',
      MANIFEST_DELAY,
      C4_DURATION
    )
  if (cons >= 1) {
    s.c1Until[type] = t + MANIFEST_DELAY + C1_DURATION
    c.at(MANIFEST_DELAY, (c2) => syncC1(c2, s))
    c.at(MANIFEST_DELAY + C1_DURATION, (c2) => syncC1(c2, s))
  }
}

function startEnigmas(c: SimContext, s: State) {
  const token = ++s.enigmaToken
  s.enigmas = ENIGMA_CAP
  const tick = (c2: SimContext) => {
    if (token !== s.enigmaToken || c2.now >= s.realmEnd) return
    s.enigmas = Math.min(ENIGMA_CAP, s.enigmas + 1)
    c2.at(s.enigmaEvery, tick)
  }
  c.at(s.enigmaEvery, tick)
}

function startZithers(c: SimContext, s: State) {
  const token = ++s.zitherToken
  const tick = (c2: SimContext) => {
    if (token !== s.zitherToken || c2.now >= s.epiphanyEnd) return
    manifest(c2, s, 'zither')
    c2.at(s.zitherEvery, tick)
  }
  c.at(s.zitherEvery, tick)
}

function openRealm(c: SimContext, s: State, epiphany: boolean) {
  const fresh = c.now >= s.realmEnd
  s.realmEnd = c.now + REALM
  if (epiphany) {
    s.epiphanyEnd = c.now + REALM
    startZithers(c, s)
  }
  if (fresh || !epiphany) startEnigmas(c, s)
}

function dropParticles(c: SimContext, s: State, label: string) {
  const own = c.characterFrame('Pingmo')
  if (own < s.particleReady) return
  s.particleReady = own + PARTICLE_CD + 1
  particleMarker(c, 0, `${label} particles`, undefined, 'Pingmo')
}

/** C6's Burst window: this hit is infused (and, a Normal Attack, one of its 7) */
function c6Hit(c: SimContext, s: State, delay: number, normal: boolean) {
  if (c.now + delay >= s.c6Until || s.c6Left <= 0) return false
  if (normal) s.c6Left--
  return true
}

export const kit = defineKit({
  characterKey: 'Pingmo',
  element: 'hydro',
  source: `${GCSIM}/shenhe (frames; Pingmo: 7.4 beta text)`,
  simOnlyBuffs: () => [
    ['Pingmo', 'cleansing'],
    ['Pingmo', 'a4Panorama'],
    ['Pingmo', 'c1Atk'],
    ['Pingmo', 'c4Manifest'],
    ['Pingmo', 'c6Cleansing'],
    ['Pingmo', 'c6Burst'],
  ],
  init: (): State => ({
    receivers: ['Pingmo'],
    cleansing: new Map(),
    enigmaEvery: sec(ENIGMA_INTERVAL),
    zitherEvery: sec(ZITHER_INTERVAL),
    lotusCd: sec(LOTUS_CD),
    pavilionCd: sec(PAVILION_CD),
    realmEnd: -1,
    epiphanyEnd: -1,
    enigmaToken: 0,
    zitherToken: 0,
    enigmas: 0,
    lotusReady: 0,
    pavilionReady: 0,
    last: {
      lotus: Number.NEGATIVE_INFINITY,
      pavilion: Number.NEGATIVE_INFINITY,
      zither: Number.NEGATIVE_INFINITY,
    },
    c1Until: { lotus: -1, pavilion: -1, zither: -1 },
    c6Until: -1,
    c6Left: 0,
    particleReady: Number.NEGATIVE_INFINITY,
  }),
  onStart(ctx, s: State) {
    const c2 = ctx.constellation('Pingmo') >= 2
    const accord = betaKits && partyHasAccord(ctx.members)
    s.receivers = ctx.members.filter(
      (m) => m === 'Pingmo' || (accord && (c2 || !!ENLIGHTENED_TYPES[m]))
    )
    const liyue = ctx.members.filter(
      (m) => m !== 'Pingmo' && getCharStat(m).region === 'liyue'
    ).length
    const red = A1_STEP * Math.min(A1_MAX, liyue)
    s.enigmaEvery = sec(ENIGMA_INTERVAL - red)
    s.zitherEvery = sec(ZITHER_INTERVAL - red)
    s.lotusCd = sec(LOTUS_CD - red)
    s.pavilionCd = sec(PAVILION_CD - red)
    ctx.note(
      'Pingmo: beta kit without a reference sim: Shenhe’s frames, Enigma timings from the game text (at most one Enigma waits to manifest; realms 20 s).'
    )
  },
  act(ctx, s: State, action, previous) {
    const cons = ctx.constellation('Pingmo')
    const c6States = [cond('c6Burst', 'on')]
    switch (action.kind) {
      case 'normal':
        return normalString(
          normals,
          action.count ?? 1,
          (i, d) => {
            const c6 = c6Hit(ctx, s, d, true)
            ctx.hit(d, {
              path: ['normal', `${i}`],
              tag: 'normal',
              element: c6 ? 'hydro' : 'physical',
              applies: true,
              icd: 'normal',
              label: `N${i + 1}`,
              ...(c6 && { states: c6States }),
            })
          },
          ctx
        )
      case 'charged': {
        const c6 = c6Hit(ctx, s, 25, false)
        ctx.hit(25, {
          path: ['charged', 'dmg'],
          tag: 'charged',
          element: c6 ? 'hydro' : 'physical',
          applies: true,
          icd: 'PoleExtraAttack',
          label: 'Charged Attack',
          ...(c6 && { states: c6States }),
        })
        return {
          frames: 81,
          framesInto: {
            normal: 48,
            skill: 49,
            burst: 49,
            dash: 25,
            jump: 25,
            swap: 46,
          },
        }
      }
      case 'plunge': {
        const c6 = c6Hit(ctx, s, 41, false)
        ctx.hit(41, {
          path: ['plunging', 'low'],
          tag: 'plunge',
          element: c6 ? 'hydro' : 'physical',
          applies: true,
          label: 'Low Plunge',
          ...(c6 && { states: c6States }),
        })
        return {
          frames: 76,
          framesInto: { normal: 59, skill: 58, burst: 58, dash: 75, swap: 61 },
        }
      }
      case 'skill':
        warnHeldPress(ctx, 'Pingmo', action, 'Sanctifying Strains')
        ctx.at(SKILL_HIT, (c2) => {
          openRealm(c2, s, false)
          dropParticles(c2, s, 'Sanctifying Strains')
        })
        ctx.hit(SKILL_HIT, {
          path: ['skill', 'dmg'],
          tag: 'skill',
          element: 'hydro',
          applies: true,
          icd: 'none',
          label: 'Sanctifying Strains',
        })
        return {
          cooldown: { key: 'skill', frames: SKILL_CD, delay: 2 },
          frames: 38,
          framesInto: {
            normal: 27,
            skill: 27,
            burst: 27,
            dash: 21,
            jump: 21,
            swap: 27,
          },
        }
      case 'burst':
        // A4: the Burst counts as all three sceneries manifested
        s.last = { lotus: ctx.now, pavilion: ctx.now, zither: ctx.now }
        ctx.buff('Pingmo', ['Pingmo', 'a4Panorama'], 'on', 0, PANORAMA)
        if (cons >= 6) {
          s.c6Until = ctx.now + C6_WINDOW
          s.c6Left = C6_HITS
        }
        ctx.at(BURST_HIT, (c2) => {
          openRealm(c2, s, true)
          dropParticles(c2, s, 'Threefold Heart-Strings')
        })
        ctx.hit(BURST_HIT, {
          path: ['burst', 'dmg'],
          tag: 'burst',
          element: 'hydro',
          applies: true,
          icd: 'none',
          label: 'Threefold Heart-Strings',
        })
        ctx.at(BURST_HIT, (c2) => gain(c2, s, 3))
        return {
          cooldown: { key: 'burst', frames: BURST_CD },
          frames: 100,
          framesInto: { normal: 99, dash: 78, jump: 79, swap: 98 },
        }
      case 'dash':
        return { frames: 22, framesInto: { jump: 3 } }
      case 'jump':
        return templateJump('lady', 'polearm', previous, ctx)
      default:
        return { frames: 30 }
    }
  },
  // Cleansing: the receiver's stack goes into this hit (before the hit's own manifestation)
  onBeforeHit(ctx, s: State, hit: SimHit) {
    if (hit.path[0].startsWith('_') || hit.damage === false) return
    const eligible =
      hit.characterKey === hit.onField
        ? ACTIVE_TAGS.includes(hit.tag)
        : hit.tag === 'skill' || hit.tag === 'burst'
    if (!eligible) return
    const own = s.cleansing.get(hit.characterKey)
    if (!own || ctx.now >= own.until || own.stacks <= 0) return
    own.stacks--
    hit.states = [...(hit.states ?? []), cond('cleansing', 'on')]
  },
  onHit(ctx, s: State, hit: SimHit) {
    if (hit.path[0].startsWith('_') || ctx.now >= s.realmEnd) return
    if (
      hit.characterKey === 'Pingmo' &&
      hit.path[0] === 'burst' &&
      VISTA_PATHS.has(hit.path[1])
    )
      return
    if (hit.characterKey === hit.onField && ACTIVE_TAGS.includes(hit.tag)) {
      if (ctx.now < s.lotusReady || s.enigmas <= 0) return
      s.lotusReady = ctx.now + s.lotusCd
      s.enigmas--
      manifest(ctx, s, 'lotus')
    } else if (hit.tag === 'skill' || hit.tag === 'burst') {
      if (ctx.now < s.pavilionReady || s.enigmas <= 0) return
      s.pavilionReady = ctx.now + s.pavilionCd
      s.enigmas--
      manifest(ctx, s, 'pavilion')
    }
  },
})
