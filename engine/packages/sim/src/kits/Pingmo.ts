import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allStats, getCharStat } from '@genshin-optimizer/gi/stats'
import { betaKits, ENLIGHTENED_TYPES, partyHasAccord } from '../enlightened'
import type { HitTag, SimContext, SimHit } from '../types'
import { defineKit } from '../types'
import {
  enemyHitlag,
  GCSIM,
  type NormalHit,
  normalString,
  particleMarker,
  templateJump,
  warnHeldPress,
} from './common'
import {
  type NormalWatcher,
  newNormalWatcher,
  watchAction,
} from './normalWatcher'

/*
 * 7.4 beta kit (gachabase beta_7.3.52): no reference sim has it yet. Her Skill's and Burst's frames
 * are KodieCalcs', from beta recordings and public hit logs, checked against the nine runs of hers
 * on lunaris.moe/runs (hits about 32 and 101 frames in). The others are Shenhe's from gcsim
 * (https://github.com/genshinsim/gcsim, AGPLv3, internal/characters/shenhe: a Liyue 5★ polearm
 * support, lady body), with Lohen's three-hit N3 (kqmsim) for her N3 and Escoffier's low plunge
 * (gcsim). The rest follows the game files:
 * - a realm (from the Skill's or the Burst's hit) lasts 20 s and follows the active character
 *   (always in range): its first Enigma comes 18 frames in, then one every interval; a recast
 *   extends it and its timers go on. An Enigma waits 10 s to manifest, past the realm's end too
 * - Lake Lotus: the active character starts a Normal Attack (the trigger of Yelan's Burst) or lands
 *   a Normal, Charged or Plunging hit; Mountain Pavilion: a member's Skill or Burst hit, the
 *   sceneries' own DMG included; Arbored Zithersong: its own Enigma every 3.4 s of the Epiphany
 *   while a realm is up, landing 45 frames later
 * - the Epiphany lasts 23 s, 3 s past its realm: Enigmas that manifest in them deal their DMG too,
 *   and its Zithersongs go on if a Skill has extended the realm
 * - a manifestation lands one frame after its trigger (assumed), and Cleansing, A4, C1, C4 and C6
 *   count from it, for its own hit too; so do the Burst's, from its hit
 * - Cleansing: each gain refreshes the 20 s of the member's stacks; one stack per hit (one target)
 * - her Skill's and Burst's own hits apply 1U Hydro with no ICD and each drop her 5 particles, one
 *   drop per 12 s between them; the sceneries share one gadget group, one application per 1.5 s
 *   (Pingmo_GadgetAttack)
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
/** Game files: the Epiphany's length; C6's infusion after its last hit with the bonus */
const EPIPHANY = sec(23)
const C6_LINGER = sec(0.5)
// from the texts (no params): trigger CDs, A1, the 6 s of A4 and C1, Cleansing, C6's hit count
const LOTUS_CD = 3
const PAVILION_CD = 4
const A1_STEP = 0.4
const A1_MAX = 2
const SCENERY = sec(6)
const CLEANSING = sec(20)
const CLEANSING_MAX = 5
const C6_HITS = 7
const FIRST_ENIGMA = 18
const ENIGMA_LIFE = sec(10)
const ZITHER_DELAY = 45
const MANIFEST_DELAY = 1
const PARTICLE_CD = sec(12)
const SKILL_HIT = 36
const SKILL_END = 43
const BURST_HIT = 104
const BURST_END = 114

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
    hitlag: [2, 2, 2],
    toNormal: 37,
    toCharged: 36,
    toAbil: 35,
    frames: 55,
  },
  {
    hitmarks: [18],
    hitlag: [0],
    toNormal: 25,
    toCharged: 27,
    toAbil: 18,
    frames: 27,
  },
  {
    hitmarks: [26],
    hitlag: [7],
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
const SCENERIES = Object.keys(VISTA) as Scenery[]
const ACTIVE_TAGS: readonly HitTag[] = ['normal', 'charged', 'plunge']

interface Realm {
  end: number
}

interface State {
  /** Who gains Cleansing with Pingmo (Accord: Enlightened members; C2: everyone) */
  receivers: CharacterKey[]
  cleansing: Map<CharacterKey, { stacks: number; until: number }>
  /** A1 timings, in frames */
  enigmaEvery: number
  zitherEvery: number
  cd: Record<'lotus' | 'pavilion', number>
  realm: Realm
  epiphany: Realm
  /** The waiting Enigmas: when each one disappears */
  enigmas: number[]
  ready: Record<'lotus' | 'pavilion', number>
  watch: NormalWatcher
  /** Until when each scenery counts for A4 and C1 */
  sceneries: Record<Scenery, number>
  /** C6: its 8 s end, its infusion ends, its hits with the bonus left */
  c6End: number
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
    c.buff('Pingmo', ['Pingmo', 'c6Cleansing'], 'on', 0, C6_CRIT, {
      hitlag: 'recipient',
    })
}

function syncC1(c: SimContext, s: State) {
  const n = SCENERIES.filter((type) => c.now < s.sceneries[type]).length
  c.state('Pingmo', ['Pingmo', 'c1Atk'], n ? `${n}` : '')
}

/** These sceneries manifest now: A4 with all three in the last 6 s, C1's stack for each */
function countSceneries(c: SimContext, s: State, types: readonly Scenery[]) {
  for (const type of types) s.sceneries[type] = c.now + SCENERY
  if (SCENERIES.every((type) => c.now < s.sceneries[type]))
    c.buff('Pingmo', ['Pingmo', 'a4Panorama'], 'on', 0, PANORAMA, {
      hitlag: 'recipient',
    })
  if (c.constellation('Pingmo') >= 1) {
    syncC1(c, s)
    c.at(SCENERY, (c2) => syncC1(c2, s))
  }
}

function manifest(c: SimContext, s: State, type: Scenery) {
  c.at(MANIFEST_DELAY, (c2) => {
    gain(c2, s, 1)
    countSceneries(c2, s, [type])
    if (c2.constellation('Pingmo') >= 4)
      c2.buff('Pingmo', ['Pingmo', 'c4Manifest'], 'on', 0, C4_DURATION, {
        hitlag: 'recipient',
      })
  })
  const damage = type === 'zither' || c.now < s.epiphany.end
  c.hit(MANIFEST_DELAY, {
    characterKey: 'Pingmo',
    element: 'hydro',
    applies: true,
    icd: 'gadget',
    icdGroup: 'PingmoGadgetAttack',
    ...(damage
      ? {
          path: ['burst', VISTA[type].path],
          tag: 'burst',
          label: VISTA[type].label,
        }
      : {
          path: ['skill', 'dmg'],
          tag: 'other',
          damage: false,
          label: `${VISTA[type].label} (Hydro)`,
        }),
  })
}

/** An Enigma waiting manifests (the oldest first), unless this scenery is on cooldown */
function trigger(c: SimContext, s: State, type: 'lotus' | 'pavilion') {
  s.enigmas = s.enigmas.filter((until) => c.now < until)
  if (c.now < s.ready[type] || !s.enigmas.length) return
  s.enigmas.shift()
  s.ready[type] = c.now + s.cd[type]
  manifest(c, s, type)
}

/** Opens a realm running `tick` every `every` frames, or extends the one standing */
function openRealm(
  c: SimContext,
  standing: Realm,
  length: number,
  first: number,
  every: number,
  tick: (c: SimContext) => void
): Realm {
  if (c.now < standing.end) {
    standing.end = c.now + length
    return standing
  }
  const realm = { end: c.now + length }
  const run = (c2: SimContext) => {
    if (c2.now >= realm.end) return
    tick(c2)
    c2.at(every, run)
  }
  c.at(first, run)
  return realm
}

function openCreation(c: SimContext, s: State) {
  s.realm = openRealm(c, s.realm, REALM, FIRST_ENIGMA, s.enigmaEvery, (c2) =>
    s.enigmas.push(c2.now + ENIGMA_LIFE)
  )
}

function openEpiphany(c: SimContext, s: State) {
  openCreation(c, s)
  s.epiphany = openRealm(
    c,
    s.epiphany,
    EPIPHANY,
    s.zitherEvery,
    s.zitherEvery,
    (c2) => {
      if (c2.now < s.realm.end)
        c2.at(ZITHER_DELAY - MANIFEST_DELAY, (c3) => manifest(c3, s, 'zither'))
    }
  )
}

function dropParticles(c: SimContext, s: State, label: string) {
  const own = c.characterFrame('Pingmo')
  if (own < s.particleReady) return
  s.particleReady = own + PARTICLE_CD + 1
  particleMarker(c, 0, `${label} particles`, undefined, 'Pingmo')
}

/**
 * C6 on a hit in the Burst's window: infused, with the bonus while its 7 Normal Attack hits last.
 * The infusion ends 0.5 s after the 7th, or the 8th that lands in them (game files)
 */
function c6Hit(
  c: SimContext,
  s: State,
  delay: number,
  normal: boolean
): Pick<SimHit, 'infused' | 'states'> {
  const at = c.now + delay
  if (at >= s.c6Until) return {}
  const bonus = s.c6Left > 0
  if (normal && s.c6Left >= 0 && --s.c6Left <= 0)
    s.c6Until = Math.min(s.c6End, at + C6_LINGER)
  return { infused: 'hydro', ...(bonus && { states: [cond('c6Burst', 'on')] }) }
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
    cd: { lotus: sec(LOTUS_CD), pavilion: sec(PAVILION_CD) },
    realm: { end: -1 },
    epiphany: { end: -1 },
    enigmas: [],
    ready: { lotus: 0, pavilion: 0 },
    watch: newNormalWatcher(),
    sceneries: { lotus: -1, pavilion: -1, zither: -1 },
    c6End: -1,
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
    s.cd = { lotus: sec(LOTUS_CD - red), pavilion: sec(PAVILION_CD - red) }
    ctx.note(
      'Pingmo: beta kit without a reference sim: Shenhe’s frames, Enigma timings from the game files (realms last 20 s; an Enigma waits up to 10 s to manifest).'
    )
  },
  onPartyAction(
    ctx,
    s: State,
    _actor,
    action,
    frames,
    normalStarts,
    stateFrames
  ) {
    watchAction(
      ctx,
      s.watch,
      action,
      frames,
      {
        delay: 'yelan',
        clock: 'Pingmo',
        active: (c) => c.now < s.realm.end + ENIGMA_LIFE,
        fire: (c) => trigger(c, s, 'lotus'),
        icd: 60,
      },
      normalStarts,
      stateFrames
    )
  },
  act(ctx, s: State, action, previous) {
    const cons = ctx.constellation('Pingmo')
    switch (action.kind) {
      case 'normal':
        return normalString(
          normals,
          action.count ?? 1,
          (i, d) =>
            ctx.hit(d, {
              path: ['normal', `${i}`],
              tag: 'normal',
              element: 'physical',
              applies: true,
              icd: 'normal',
              label: `N${i + 1}`,
              ...c6Hit(ctx, s, d, true),
            }),
          ctx
        )
      case 'charged':
        ctx.hit(25, {
          path: ['charged', 'dmg'],
          tag: 'charged',
          element: 'physical',
          applies: true,
          icd: 'PoleExtraAttack',
          label: 'Charged Attack',
          ...c6Hit(ctx, s, 25, false),
        })
        enemyHitlag(ctx, 25)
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
      case 'plunge':
        ctx.hit(41, {
          path: ['plunging', 'low'],
          tag: 'plunge',
          element: 'physical',
          applies: true,
          label: 'Low Plunge',
          ...c6Hit(ctx, s, 41, false),
        })
        return {
          frames: 76,
          framesInto: { normal: 59, skill: 58, burst: 58, dash: 75, swap: 61 },
        }
      case 'skill':
        warnHeldPress(ctx, 'Pingmo', action, 'Sanctifying Strains')
        ctx.at(SKILL_HIT, (c2) => {
          openCreation(c2, s)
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
          frames: SKILL_END,
        }
      case 'burst':
        ctx.at(BURST_HIT, (c2) => {
          gain(c2, s, 3)
          countSceneries(c2, s, SCENERIES)
          openEpiphany(c2, s)
          if (cons >= 6) {
            s.c6End = c2.now + C6_WINDOW
            s.c6Until = s.c6End
            s.c6Left = C6_HITS
          }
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
        return {
          cooldown: { key: 'burst', frames: BURST_CD },
          frames: BURST_END,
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
    if (hit.path[0].startsWith('_')) return
    if (hit.characterKey === hit.onField && ACTIVE_TAGS.includes(hit.tag))
      trigger(ctx, s, 'lotus')
    else if (hit.tag === 'skill' || hit.tag === 'burst')
      trigger(ctx, s, 'pavilion')
  },
})
