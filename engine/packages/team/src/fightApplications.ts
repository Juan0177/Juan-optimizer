import type { ElectroHits, FightCycle } from '@genshin-optimizer/engine/fight'
import { MOONGECKO } from '@genshin-optimizer/engine/fight'
import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import { icdTracker } from '@genshin-optimizer/engine/sim'
import type {
  CharacterKey,
  ElementWithPhyKey,
} from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { getCharStat } from '@genshin-optimizer/gi/stats'

/** What the team's written rotation does to the enemy, per second */
export interface FightApplications {
  /** Gauge units applied, by element: its hits that apply it through their ICD */
  gauge: Partial<Record<ElementWithPhyKey, number>>
  /** Its Electro hits, by what each takes off Wavebinder's Courage */
  electroHits: ElectroHits
  /** Seconds it takes to break the Moongecko's Moonstone Anchor ward (`wardTimeOf`) */
  wardSeconds: number
  /** Its Radiance, active Nightsoul's Blessing and Cryo hits over one rotation */
  cycle?: FightCycle
  /** Its reactions per second, by reaction */
  reactions?: Partial<Record<string, number>>
  /** One rotation's hits as played, and how long it takes (its damage over time) */
  played?: PlayedHits
  /** Its first rotation from no energy: played once from the start */
  opening?: PlayedAttacks
  /**
   * One rotation at its steady pace, what follows `opening`: only where the timing counts
   * rotations from the start (the damage shown then has the first one in it)
   */
  steady?: PlayedAttacks
}

/** A play's attacks, how long it takes and its hits */
export interface PlayedAttacks {
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>
  seconds: number
  hits?: PlayedHit[]
}

/** A played hit: seconds from its rotation's start, whose, its sheet node and weight */
export interface PlayedHit {
  t: number
  characterKey: CharacterKey
  path: string[]
  weight: number
}
export interface PlayedHits {
  seconds: number
  hits: PlayedHit[]
}

/** The hits from `start` for `frames` frames, timed from `start` */
export function playedHits(
  hits: readonly SimHit[],
  start: number,
  frames: number
): PlayedHit[] {
  return hits
    .filter(
      (h) => h.path[0] !== '_marker' && h.t >= start && h.t < start + frames
    )
    .map((h) => ({
      t: (h.t - start) / 60,
      characterKey: h.characterKey,
      path: h.path,
      weight: h.weight ?? 1,
    }))
}

const MELEE = ['sword', 'claymore', 'polearm']
/**
 * Seconds a played rotation's hits take to break the Radiant Moongecko's Moonstone Anchor ward
 * (`MOONGECKO`: 9 layers of 4U Geo, 100 durability each), the rotation looped from its start.
 * Its poise takes a Geo ward down (the wiki's Ward page, from the game's cost ratios): a Blunt hit
 * 0.35 of its poise (claymores' normal and charged attacks, plunges, Geo attacks: gcsim's Shatter
 * rule), another melee hit 0.05. Poise: the kit's, else 100 (Blunt) or 50. A hit takes at most the
 * layer left; none land in the 0.1 s before the next layer. Not within 120 s: Infinity. `start`:
 * the kept rotation's first frame (its hits' times are the whole play's)
 */
export function wardTimeOf(
  hits: readonly SimHit[],
  frames: number,
  start = 0
): number {
  const cost = (hit: SimHit) => {
    // (reaction damage, Lunar or Stellar included, strikes with no poise: only the members'
    // own attacks wear the ward down)
    if (
      hit.path[0] === '_marker' ||
      hit.path[0] === '_heal' ||
      hit.path[0] === 'reaction' ||
      hit.path[0] === '_reaction' ||
      !['normal', 'charged', 'plunge', 'skill', 'burst'].includes(hit.tag)
    )
      return 0
    const weapon = getCharStat(hit.characterKey).weaponType
    const attack =
      hit.tag === 'normal' || hit.tag === 'charged' || hit.tag === 'plunge'
    const blunt =
      hit.blunt ||
      hit.element === 'geo' ||
      (hit.tag === 'plunge' && hit.durability !== 0) ||
      ((hit.tag === 'normal' || hit.tag === 'charged') && weapon === 'claymore')
    const melee = attack && MELEE.includes(weapon)
    if (!blunt && !melee) return 0
    const poise = hit.poiseDamage ?? (blunt ? 100 : 50)
    return (blunt ? 0.35 : 0.05) * poise * (hit.weight ?? 1)
  }
  const sorted = hits
    .map((hit) => ({ t: hit.t - start, cost: cost(hit) }))
    .filter((h) => h.cost > 0)
    .sort((a, b) => a.t - b.t)
  if (!sorted.length || frames <= 0) return Number.POSITIVE_INFINITY
  let layers = 0
  let left: number = MOONGECKO.layerDurability
  let ready = 0
  for (let loop = 0; (loop * frames) / 60 < 120; loop++)
    for (const hit of sorted) {
      const time = (loop * frames + hit.t) / 60
      if (time < ready) continue
      left -= hit.cost
      if (left > 1e-9) continue
      if (++layers >= MOONGECKO.layers) return time
      left = MOONGECKO.layerDurability
      ready = time + MOONGECKO.layerGap
    }
  return Number.POSITIVE_INFINITY
}

/**
 * Members whose kit heals the party (the rotation kits' heals): they break the Moongecko's Radiant
 * Cocoon. Not counted: self-heals (Hu Tao), a constellation's heal (Gorou, Dehya), Xingqiu's
 * small Rain Sword heal
 */
export const PARTY_HEALERS: ReadonlySet<CharacterKey> = new Set<CharacterKey>([
  'Alyosha',
  'Baizhu',
  'Barbara',
  'Bennett',
  'Charlotte',
  'Chevreuse',
  'Diona',
  'Dori',
  'Escoffier',
  'Furina',
  'Iansan',
  'Ifa',
  'Jahoda',
  'Jean',
  'KukiShinobu',
  'Linnea',
  'Mika',
  'Noelle',
  'Qiqi',
  'SangonomiyaKokomi',
  'Sayu',
  'Sigewinne',
  'Vodyanitsa',
  'Xianyun',
  'Xilonen',
  'Yaoyao',
  'YumemizukiMizuki',
])

/**
 * A played rotation's hits, per second: the gauge units each element applies through its ICD, and
 * its Electro hits by what each takes off Wavebinder's Courage
 */
export function applicationsOf(
  hits: readonly SimHit[],
  frames: number,
  start = 0,
  played?: Pick<SimulationResult, 'buffWindows' | 'actions' | 'nightsoulSpans'>
): FightApplications {
  return {
    ...gaugeOf(hits, frames, start),
    cycle: cycleOf(hits, frames, start, played),
    reactions: reactionsOf(hits, frames, start),
  }
}

/** How long a Stellar reaction keeps Radiance: Stellar Glimmer on the enemy (reactions.ts) */
const RADIANCE_SECONDS: Record<string, number> = {
  stellarConduct: 6,
  stellarSwirl: 8,
}

/** Windows merged, within one looped rotation of `seconds` (a window past its end wraps) */
function loopWindows(windows: [number, number][], seconds: number) {
  const parts: [number, number][] = []
  for (const [a, b] of windows) {
    if (!(b > a)) continue
    if (b - a >= seconds) return [[0, seconds]] as [number, number][]
    const from = ((a % seconds) + seconds) % seconds
    const to = from + (b - a)
    if (to <= seconds) parts.push([from, to])
    else parts.push([from, seconds], [0, to - seconds])
  }
  parts.sort((x, y) => x[0] - y[0])
  const merged: [number, number][] = []
  for (const [a, b] of parts) {
    const last = merged[merged.length - 1]
    if (last && a <= last[1] + 1e-9) last[1] = Math.max(last[1], b)
    else merged.push([a, b])
  }
  return merged
}

/** One played rotation's Radiance, active Nightsoul's Blessing and Cryo hits (`FightCycle`) */
function cycleOf(
  hits: readonly SimHit[],
  frames: number,
  start: number,
  played?: Pick<SimulationResult, 'buffWindows' | 'actions' | 'nightsoulSpans'>
): FightCycle | undefined {
  const seconds = frames / 60
  if (!(seconds > 0)) return undefined
  const end = start + frames
  const within = (t: number) => t >= start && t < end
  const radiance: [number, number][] = []
  const cryoHits: [number, number][] = []
  const swirls: NonNullable<FightCycle['swirls']> = []
  for (const h of hits) {
    if (!within(h.t)) continue
    const at = (h.t - start) / 60
    if (h.path[0] === '_reaction') {
      const last = RADIANCE_SECONDS[h.path[1] ?? '']
      if (last) radiance.push([at, at + last])
      if (h.spread && (h.element === 'pyro' || h.element === 'electro'))
        swirls.push([at, h.element, h.spread * (h.weight ?? 1)])
      continue
    }
    if (h.path[0].startsWith('_')) continue
    if (h.element === 'cryo') cryoHits.push([at, h.weight ?? 1])
  }
  const blessing: [number, number][] = []
  for (const w of played?.buffWindows ?? []) {
    if (
      w.path[0] !== 'ObsidianCodex' ||
      w.path[1] !== '2NightsoulBlessing' ||
      w.value !== 'on'
    )
      continue
    const a = Math.max(w.start, start)
    const b = Math.min(w.end, end)
    if (b > a) blessing.push([(a - start) / 60, (b - start) / 60])
  }
  const anyBlessing: [number, number][] = []
  const entries: number[] = []
  for (const span of played?.nightsoulSpans ?? []) {
    if (span.start >= start && span.start < end)
      entries.push((span.start - start) / 60)
    const a = Math.max(span.start, start)
    const b = Math.min(span.end, end)
    if (b > a) anyBlessing.push([(a - start) / 60, (b - start) / 60])
  }
  return {
    seconds,
    radiance: loopWindows(radiance, seconds),
    nightsoul: loopWindows(blessing, seconds),
    anyNightsoul: loopWindows(anyBlessing, seconds),
    nightsoulEntries: entries.sort((x, y) => x - y),
    cryoHits: cryoHits.sort((x, y) => x[0] - y[0]),
    swirls: swirls.sort((x, y) => x[0] - y[0]),
  }
}

/** A played rotation's reactions per second, by reaction (its reaction marks) */
function reactionsOf(hits: readonly SimHit[], frames: number, start: number) {
  const seconds = frames / 60
  const out: Partial<Record<string, number>> = {}
  if (!(seconds > 0)) return out
  for (const h of hits) {
    if (h.path[0] !== '_reaction' || !h.path[1]) continue
    if (h.t < start || h.t >= start + frames) continue
    out[h.path[1]] = (out[h.path[1]] ?? 0) + (h.weight ?? 1) / seconds
  }
  return out
}

function gaugeOf(
  hits: readonly SimHit[],
  frames: number,
  start: number
): Omit<FightApplications, 'cycle' | 'reactions'> {
  const passes = icdTracker()
  const units: Partial<Record<ElementWithPhyKey, number>> = {}
  const electro = { stellar: 0, units: 0, plain: 0 }
  for (const hit of [...hits].sort((a, b) => a.t - b.t)) {
    if (hit.path[0] === '_marker') continue
    const weight = hit.weight ?? 1
    // (an Electro hit: Stellar Glimmer DMG, or one applying its element, or none)
    const isElectro = hit.element === 'electro'
    const stellar =
      isElectro &&
      (hit.tag === 'directStellarConduct' || hit.tag === 'directStellarSwirl')
    if (stellar) electro.stellar += weight
    const durability = hit.durability ?? 25
    if (
      !hit.applies ||
      hit.element === 'physical' ||
      durability <= 0 ||
      !passes(hit)
    ) {
      if (isElectro && !stellar) electro.plain += weight
      continue
    }
    units[hit.element] = (units[hit.element] ?? 0) + (durability / 25) * weight
    // (the game counts its durability in whole units, at most 4U)
    if (isElectro && !stellar)
      electro.units += Math.min(4, Math.ceil(durability / 25)) * weight
  }
  const seconds = frames / 60
  return {
    gauge: Object.fromEntries(
      Object.entries(units).map(([e, u]) => [e, u / seconds])
    ) as Partial<Record<ElementWithPhyKey, number>>,
    electroHits: {
      stellar: electro.stellar / seconds,
      units: electro.units / seconds,
      plain: electro.plain / seconds,
    },
    wardSeconds: wardTimeOf(hits, frames, start),
  }
}

/**
 * Attacks dealing Stellar Glimmer DMG (Stellar-Conduct or -Swirl), as the kits deal them (their
 * hits tagged directStellar…), beyond the nodes named so: an attack entered by hand does not say
 * so itself
 */
const STELLAR_ATTACKS: Partial<Record<CharacterKey, RegExp>> = {
  Anastasya: /\.\w+S[cs]$/,
  Danica: /^(skill\.(onField|entry)Dmg|burst\.hit[15]ScDmg)$/,
  Mitya:
    /^(skill\.(tap|hold|steadyConsume|steadyDetonate)Dmg|constellation4\.dmg)$/,
  Wriothesley:
    /^(passive1\.(hit[35]|lusterDmg)|constellation6\.(hit5|lusterDmg))$/,
  YaeMiko: /^lockedPassive\.dmg$/,
  YumemizukiMizuki: /^(lockedPassive\.skillContSsDmg|constellation1\.ssDmg)$/,
}
export const stellarAttack = (ck: CharacterKey, attack: TeamOptAttack) =>
  /stellar/i.test(attack.path[attack.path.length - 1] ?? '') ||
  !!STELLAR_ATTACKS[ck]?.test(attack.path.join('.'))
