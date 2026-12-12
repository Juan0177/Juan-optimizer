import type { EnergyGauge } from '@genshin-optimizer/engine/energy'
import type {
  SimBuffOwner,
  SimGear,
  SimHit,
  SimResourceWindow,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import { polestarBonus } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allCharacterKeys,
  allWeaponKeys,
} from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { BuffEffect } from './buffs'

/** One stretch of a track: its value from `start` to `end` (frames) */
export interface TrackSegment {
  start: number
  end: number
  value: string
  /** How a resource's value reads, when not as its number ("1 +3/6") */
  text?: string
}

/**
 * A conditional the simulation follows over the rotation: a resource or stack count (`steps`: its
 * values are numbers), or a buff that is on or in a named state (`ribbon`)
 */
export interface TimelineTrack {
  key: string
  owner: SimBuffOwner
  path: string[]
  kind: 'steps' | 'ribbon'
  /** Where it belongs: a member's own kit, the team's (reactions), or a weapon's or set's */
  group: 'kit' | 'team' | 'gear'
  segments: TrackSegment[]
  /** The highest value of a `steps` track */
  max: number
  /** On for the whole rotation by the member's own setting (the simulation does not time it) */
  constant?: boolean
  /** A kit's resource (`SimulationResult.resources`): no conditional, named by its kit */
  resource?: { name: string; about?: string }
}

const CHARACTERS: ReadonlySet<string> = new Set(allCharacterKeys)
const refKey = (b: { owner: string; path: string[] }) =>
  `${b.owner}|${b.path.join('.')}`
const isNumber = (value: string) => value !== '' && Number.isFinite(+value)

/**
 * The simulation's buff windows as tracks over the kept rotation: per conditional, its value at
 * every moment (stacking windows as their count, otherwise the latest window's state), clipped to
 * the rotation. Conditionals that are never on in it are left out.
 */
export function timelineTracks(sim: SimulationResult): TimelineTrack[] {
  const from = sim.start
  const to = sim.start + sim.frames
  const byRef = new Map<string, SimulationResult['buffWindows']>()
  for (const w of sim.buffWindows) {
    if (w.path[1]?.startsWith('_') || w.end <= w.start || w.offOnly) continue
    if (w.end <= from || w.start >= to || !w.value) continue
    const key = refKey(w)
    const list = byRef.get(key)
    if (list) list.push(w)
    else byRef.set(key, [w])
  }
  const tracks: TimelineTrack[] = []
  for (const [key, windows] of byRef) {
    const { owner, path } = windows[0]
    const stacking =
      windows.every((w) => w.value === '1') &&
      (!!path[1]?.toLowerCase().includes('stack') ||
        windows.some((w) => w.max !== undefined))
    const cap = Math.max(...windows.map((w) => w.max ?? 3))
    const bounds = [
      ...new Set(
        windows.flatMap((w) => [Math.max(from, w.start), Math.min(to, w.end)])
      ),
    ].sort((a, b) => a - b)
    const segments: TrackSegment[] = []
    for (let i = 0; i + 1 < bounds.length; i++) {
      const start = bounds[i]
      const end = bounds[i + 1]
      const on = windows.filter((w) => w.start <= start && start < w.end)
      if (!on.length) continue
      const value = stacking
        ? `${Math.min(cap, on.length)}`
        : on.reduce((latest, w) => (w.start >= latest.start ? w : latest)).value
      const last = segments[segments.length - 1]
      if (last && last.end === start && last.value === value) last.end = end
      else segments.push({ start, end, value })
    }
    if (!segments.length) continue
    const steps = segments.every((s) => isNumber(s.value))
    tracks.push({
      key,
      owner,
      path,
      kind: steps ? 'steps' : 'ribbon',
      group:
        owner === 'team' ? 'team' : CHARACTERS.has(path[0]) ? 'kit' : 'gear',
      segments,
      max: steps ? Math.max(1, ...segments.map((s) => +s.value)) : 1,
    })
  }
  return [...tracks, ...resourceTracks(sim.resources ?? [], from, to)]
}

/** The kits' resources as `steps` tracks over [from, to) */
function resourceTracks(
  windows: readonly SimResourceWindow[],
  from: number,
  to: number
): TimelineTrack[] {
  const byRef = new Map<string, SimResourceWindow[]>()
  for (const w of windows) {
    if (w.end <= from || w.start >= to || w.end <= w.start) continue
    const key = `${w.owner}|${w.name}`
    const list = byRef.get(key)
    if (list) list.push(w)
    else byRef.set(key, [w])
  }
  return [...byRef].flatMap(([key, list]): TimelineTrack[] => {
    const segments: TrackSegment[] = []
    for (const w of [...list].sort((a, b) => a.start - b.start)) {
      const value = String(+w.value.toFixed(2))
      const start = Math.max(from, w.start)
      const end = Math.min(to, w.end)
      const last = segments[segments.length - 1]
      if (last && last.end === start && last.value === value) last.end = end
      else segments.push({ start, end, value, ...(w.text && { text: w.text }) })
    }
    if (segments.every((s) => +s.value === 0)) return []
    const { owner, name, about } = list[list.length - 1]
    // (a meter whose scale grows with it, Bond of Life's: its largest)
    const max = Math.max(...list.map((w) => w.max))
    return [
      {
        key: `resource|${key}`,
        owner,
        path: [owner, name],
        kind: 'steps',
        group: 'kit',
        segments,
        max,
        resource: { name, ...(about && { about }) },
      },
    ]
  })
}

/** A buff's key among a moment's effects: its owner, its conditional and its state */
export const momentBuffKey = (buff: {
  owner: string
  path: readonly string[]
  value: string
}) => `${buff.owner}|${buff.path.join('.')}|${buff.value}`

/** What each buff up at a moment gives, by `momentBuffKey` */
export type MomentEffects = ReadonlyMap<string, BuffEffect[]>

/** A track's value at a frame ('' when it is off) */
export const trackValueAt = (track: TimelineTrack, frame: number) =>
  track.segments.find((s) => s.start <= frame && frame < s.end)?.value ?? ''

/** How a track's value at a frame reads (a resource's own text, else the value) */
export const trackTextAt = (track: TimelineTrack, frame: number) => {
  const segment = track.segments.find((s) => s.start <= frame && frame < s.end)
  return segment ? (segment.text ?? segment.value) : ''
}

/** The element an aura shows as (the reaction auras by their own name) */
export const AURA_ORDER = [
  'pyro',
  'hydro',
  'electro',
  'cryo',
  'dendro',
  'quicken',
  'frozen',
  'burning',
] as const
export type AuraKey = (typeof AURA_ORDER)[number]

/** Each aura's stretches over the kept rotation (from `SimulationResult.auras`) */
export function auraLanes(
  sim: SimulationResult
): { aura: AuraKey; segments: { start: number; end: number }[] }[] {
  const log = sim.auras
  if (!log?.length) return []
  const end = sim.start + sim.frames
  const lanes = new Map<AuraKey, { start: number; end: number }[]>()
  log.forEach((entry, i) => {
    const until = log[i + 1]?.t ?? end
    for (const aura of AURA_ORDER) {
      if (!(aura in entry.auras)) continue
      const list = lanes.get(aura) ?? []
      const last = list[list.length - 1]
      if (last && last.end === entry.t) last.end = until
      else list.push({ start: entry.t, end: until })
      lanes.set(aura, list)
    }
  })
  return AURA_ORDER.flatMap((aura) => {
    const segments = lanes.get(aura)
    return segments ? [{ aura, segments }] : []
  })
}

/** The auras on the enemy at a frame */
export function aurasAt(sim: SimulationResult, frame: number): AuraKey[] {
  const log = sim.auras
  if (!log?.length) return []
  let entry = log[0]
  for (const e of log) {
    if (e.t > frame) break
    entry = e
  }
  return AURA_ORDER.filter((aura) => aura in entry.auras)
}

/** Who is on the field at a frame: the member the latest action or swap before it belongs to */
export function onFieldAt(
  sim: SimulationResult,
  frame: number
): CharacterKey | undefined {
  let found: { t: number; characterKey: CharacterKey } | undefined
  for (const a of sim.actions)
    if (a.start <= frame && (!found || a.start >= found.t))
      found = { t: a.start, characterKey: a.characterKey }
  for (const w of sim.swaps ?? []) {
    const at = w.start + w.frames
    if (at <= frame && (!found || at >= found.t))
      found = { t: at, characterKey: w.to }
  }
  return found?.characterKey ?? sim.actions[0]?.characterKey
}

/** The element a hit applied through its ICD (with the simulation's `auraTimeline`) */
export const appliedElement = (
  sim: SimulationResult,
  hit: Pick<SimHit, 't' | 'characterKey' | 'label'>
) =>
  sim.applications?.find(
    (a) =>
      a.t === hit.t &&
      a.characterKey === hit.characterKey &&
      a.label === hit.label
  )?.element

/** The rotation's damaging hits (no markers), in time order */
export const damagingHits = (sim: SimulationResult): SimHit[] =>
  sim.hits.filter(
    (h) =>
      !h.path[0]?.startsWith('_') &&
      h.t >= sim.start &&
      h.t <= sim.start + sim.frames
  )

/** A reaction as the timeline marks it */
export interface HitReaction {
  /** What the legend counts it as: the reaction, a Swirl by its element ('hydroSwirl') */
  key: string
  /** Its colour's key in the theme's palette ('vaporize', 'swirl', 'lunarcharged'…) */
  palette: string
  /** The elements that meet in it, as the legend shows them */
  elements: readonly string[]
  /** The reaction's own damage (Overloaded, a Swirl…), not a hit it amplified (Vaporize, Spread…) */
  own: boolean
}

/** The amplifying and additive reactions' elements (Spread and Aggravate: on Quicken) */
const AMPLIFIED: Record<string, readonly string[]> = {
  vaporize: ['pyro', 'hydro'],
  melt: ['pyro', 'cryo'],
  spread: ['dendro', 'electro'],
  aggravate: ['electro', 'dendro'],
}
/**
 * The reactions that deal damage of their own, by the sim's reaction node. Not Lunar or Stellar
 * reactions: in their teams nearly every hit is one, so their hits keep their own hue instead
 */
const OWN_DAMAGE: Record<string, readonly string[]> = {
  overloaded: ['pyro', 'electro'],
  superconduct: ['cryo', 'electro'],
  electrocharged: ['electro', 'hydro'],
  burning: ['pyro', 'dendro'],
  bloom: ['dendro', 'hydro'],
  hyperbloom: ['electro', 'dendro'],
  burgeon: ['pyro', 'dendro'],
  shattered: ['cryo', 'geo'],
}

/** The reaction a hit is part of: one it amplified, or the reaction's own damage */
export function hitReaction(
  hit: Pick<SimHit, 'path' | 'reaction'>
): HitReaction | undefined {
  if (hit.reaction)
    return {
      key: hit.reaction,
      palette: hit.reaction,
      elements: AMPLIFIED[hit.reaction] ?? [],
      own: false,
    }
  if (hit.path[0] !== 'reaction') return undefined
  const node = hit.path[1] ?? ''
  const swirled = /^([a-z]+)Swirl$/.exec(node)?.[1]
  if (swirled)
    return {
      key: node,
      palette: 'swirl',
      elements: ['anemo', swirled],
      own: true,
    }
  const elements = OWN_DAMAGE[node]
  return elements
    ? { key: node, palette: node, elements, own: true }
    : undefined
}

/**
 * The two elements a reaction's glyph shows: an amplified hit's own element, then the one it met;
 * a reaction's own damage, its pair
 */
export function reactionElements(
  hit: Pick<SimHit, 'element'>,
  reaction: HitReaction
): readonly [string, string] {
  const [a = hit.element, b = a] = reaction.own
    ? reaction.elements
    : [hit.element, ...reaction.elements.filter((e) => e !== hit.element)]
  return [a, b]
}

/** An amplifying reaction's multiplier, by its trigger's element (additive ones: none) */
export function amplifiedBy(hit: Pick<SimHit, 'reaction' | 'element'>) {
  if (hit.reaction === 'vaporize') return hit.element === 'pyro' ? 1.5 : 2
  if (hit.reaction === 'melt') return hit.element === 'pyro' ? 2 : 1.5
  return undefined
}

/** The auras an amplified hit needs, by the reaction and the hit's element */
const NEEDS: Record<string, Partial<Record<string, readonly AuraKey[]>>> = {
  vaporize: { pyro: ['hydro'], hydro: ['pyro', 'burning'] },
  melt: { pyro: ['cryo', 'frozen'], cryo: ['pyro', 'burning'] },
  spread: { dendro: ['quicken'] },
  aggravate: { electro: ['quicken'] },
}

/** An attack that amplifies a reaction: its hits, those that did, and why the others didn't */
export interface ReactionAttack {
  characterKey: CharacterKey
  label: string
  element: SimHit['element']
  hits: number
  reacted: number
  /** Hits that found none of the auras it needs on the enemy (with the aura log) */
  noAura: number
  /** Hits that found the aura but didn't react: their element on cooldown, or another took it */
  other: number
}

/** A reaction in a play: how many, their damage, and who or what set them off */
export interface ReactionRow extends HitReaction {
  count: number
  damage: number
  /** For a reaction a hit amplifies: its attacks, most hits first */
  attacks: ReactionAttack[]
  /** For a reaction's own damage: who set it off, most damage first */
  triggers: { characterKey: CharacterKey; count: number; damage: number }[]
}

/**
 * The reactions in a play's hits (`damagingHits`), in order of first appearance; `damage`: each
 * hit's (absent: none counted). Why a hit didn't react comes from the enemy's aura log
 * (`auraTimeline`); without it every miss counts as `other`.
 */
export function reactionSummary(
  sim: SimulationResult,
  hits: readonly SimHit[],
  damage?: (hit: SimHit) => number | undefined
): ReactionRow[] {
  const rows = new Map<string, ReactionRow>()
  const logged = !!sim.auras?.length
  for (const hit of hits) {
    const reaction = hitReaction(hit)
    if (!reaction) continue
    const row = rows.get(reaction.key) ?? {
      ...reaction,
      count: 0,
      damage: 0,
      attacks: [],
      triggers: [],
    }
    row.count++
    const d = damage?.(hit) ?? 0
    row.damage += d
    if (reaction.own) {
      const by = row.triggers.find((x) => x.characterKey === hit.characterKey)
      if (by) {
        by.count++
        by.damage += d
      } else
        row.triggers.push({
          characterKey: hit.characterKey,
          count: 1,
          damage: d,
        })
    }
    rows.set(reaction.key, row)
  }
  // (an amplified reaction's attacks: every hit of an attack that reacted at least once)
  for (const row of rows.values()) {
    const needs = NEEDS[row.key]
    if (!needs) continue
    const attacks = new Map<string, ReactionAttack>()
    for (const hit of hits) {
      if (hit.reaction === row.key) {
        const key = `${hit.characterKey}|${hit.label}`
        if (!attacks.has(key))
          attacks.set(key, {
            characterKey: hit.characterKey,
            label: hit.label,
            element: hit.element,
            hits: 0,
            reacted: 0,
            noAura: 0,
            other: 0,
          })
      }
    }
    for (const hit of hits) {
      const attack = attacks.get(`${hit.characterKey}|${hit.label}`)
      if (!attack || hitReaction(hit)?.own) continue
      attack.hits++
      if (hit.reaction === row.key) attack.reacted++
      else if (
        logged &&
        !(needs[hit.element] ?? []).some((aura) =>
          aurasAt(sim, hit.t).includes(aura)
        )
      )
        attack.noAura++
      else attack.other++
    }
    row.attacks = [...attacks.values()].sort((a, b) => b.hits - a.hits)
  }
  for (const row of rows.values())
    row.triggers.sort((a, b) => b.damage - a.damage)
  return [...rows.values()]
}

/** The reactions among some hits, each with how many there are, in order of first appearance */
export function reactionCounts(hits: readonly SimHit[]) {
  const counts = new Map<string, HitReaction & { count: number; hit: SimHit }>()
  for (const hit of hits) {
    const reaction = hitReaction(hit)
    if (!reaction) continue
    const known = counts.get(reaction.key)
    if (known) known.count++
    else counts.set(reaction.key, { ...reaction, count: 1, hit })
  }
  return [...counts.values()]
}

/**
 * The damage of the hits in a stretch of the timeline (frames `from` to `to`, both included): in
 * all, each member's, and per second of the stretch
 */
export function stretchDamage(
  hits: readonly SimHit[],
  damage: (hit: SimHit) => number | undefined,
  from: number,
  to: number
) {
  const members = new Map<CharacterKey, number>()
  let total = 0
  for (const h of hits) {
    if (h.t < from || h.t > to) continue
    const d = damage(h) ?? 0
    total += d
    members.set(h.characterKey, (members.get(h.characterKey) ?? 0) + d)
  }
  const seconds = Math.max(1, to - from) / 60
  return { total, members, seconds, dps: total / seconds }
}

/** A counted rotation as the readout measures it: where it is and its hits' damage */
interface MeasuredRotation {
  start: number
  frames: number
  hits: { t: number; characterKey: CharacterKey; damage: number }[]
}
/**
 * The play the result counts, as the readout measures it: every sample (by its probability) and
 * its counted rotations, so the figures are the result's (its average over the samples)
 */
export interface MeasuredPlay {
  samples: { probability: number; rotations: MeasuredRotation[] }[]
  rotations: number
}
export function measuredPlay(
  sim: SimulationResult,
  damage: (hit: SimHit) => number | undefined
): MeasuredPlay {
  const samples = (
    sim.samples?.length ? sim.samples : [{ probability: 1, result: sim }]
  ).map(({ probability, result }) => {
    const end = result.start + result.frames
    const starts = result.rotationStarts?.length
      ? result.rotationStarts
      : [result.start]
    const hits = result.hits.filter((h) => !h.path[0]?.startsWith('_'))
    return {
      probability,
      rotations: starts.map((from, i) => {
        const to = starts[i + 1] ?? end
        return {
          start: from,
          frames: Math.max(1, to - from),
          hits: hits
            .filter((h) => h.t >= from && h.t < to)
            .map((h) => ({
              t: h.t,
              characterKey: h.characterKey,
              damage: damage(h) ?? 0,
            })),
        }
      }),
    }
  })
  return { samples, rotations: samples[0]?.rotations.length ?? 0 }
}

/** A point of a measured play: one of its rotations and how far through it (0 to 1) */
export interface MeasuredPoint {
  rotation: number
  through: number
}
/**
 * What a measured play deals from `a` to `b` (both included), per sample by its probability: in
 * all and each member's, the time it takes (frames) and its share of all the play deals. With
 * `fold`, every rotation from `a.through` to `b.through` (the average rotation's stretch).
 */
export function measuredRange(
  play: MeasuredPlay,
  a: MeasuredPoint,
  b: MeasuredPoint,
  fold = false
) {
  const members = new Map<CharacterKey, number>()
  let total = 0
  let all = 0
  let frames = 0
  for (const { probability, rotations } of play.samples)
    rotations.forEach((r, j) => {
      const weight = fold ? probability / rotations.length : probability
      for (const h of r.hits) all += weight * h.damage
      if (!fold && (j < a.rotation || j > b.rotation)) return
      const from = fold || j === a.rotation ? a.through : 0
      const to = fold || j === b.rotation ? b.through : 1
      if (to <= from) return
      const lo = r.start + from * r.frames
      const hi = r.start + to * r.frames
      frames += weight * (hi - lo)
      for (const h of r.hits) {
        if (h.t < lo || (to < 1 && h.t > hi)) continue
        total += weight * h.damage
        members.set(
          h.characterKey,
          (members.get(h.characterKey) ?? 0) + weight * h.damage
        )
      }
    })
  return { total, members, frames, share: all > 0 ? total / all : 0 }
}

/**
 * The rotations a stretch covers exactly, from one's start to another's (or the strip's `end`):
 * the first and the last of them, by their marks' labels (the opener's, or a rotation's number)
 */
export function coveredRotations<Label>(
  marks: readonly { t: number; label: Label }[],
  from: number,
  to: number,
  end: number
): { first: Label; last: Label } | undefined {
  const lines = [...marks.map((m) => m.t), end]
  const a = lines.indexOf(from)
  const b = lines.indexOf(to, a + 1)
  if (a < 0 || b <= a || !marks[a] || !marks[b - 1]) return undefined
  return { first: marks[a].label, last: marks[b - 1].label }
}

/**
 * What the team plays under over the rotation, by time and by damage: Cryo Resonance (two Cryo
 * members in a team of four: +15% CRIT Rate against an enemy affected by Cryo or Frozen) and the
 * Polestar Field (Stellar-Conduct)
 */
export interface RotationConditions {
  cryo?: {
    /** Share of the rotation the enemy is affected by Cryo or Frozen */
    time: number
    /** Share of the damage that can crit dealt then (no transformative reactions) */
    damage?: number
    /** Each member's own: of their hits that can crit (all, on the field or off), and of that damage */
    members?: { characterKey: CharacterKey; hits: number; damage?: number }[]
  }
  polestar?: {
    /** Share of the rotation the field is up */
    time: number
    /** Its stacks on average while up */
    stacks: number
    /** The stacks the Cryo, Electro and Stellar-Conduct damage got, weighed by that damage */
    damageStacks?: number
    /** Members adding stacks to each field record (counted in `stacks`) */
    bonus: { characterKey: CharacterKey; stacks: number }[]
    /** Each member's own, on the hits it boosts: of them while up, their stacks, by their damage */
    members?: {
      characterKey: CharacterKey
      hits: number
      stacks?: number
      damageStacks?: number
    }[]
  }
}

const segmentAt = (track: TimelineTrack | undefined, frame: number) =>
  track?.segments.find((s) => s.start <= frame && frame < s.end)

export function rotationConditions(
  sim: SimulationResult,
  tracks: readonly TimelineTrack[],
  members: readonly CharacterKey[],
  damage?: (hit: SimHit) => number | undefined
): RotationConditions {
  const from = sim.start
  const to = sim.start + sim.frames
  if (!(sim.frames > 0)) return {}
  const inRotation = sim.hits.filter(
    (h) => h.t >= from && h.t < to && !h.path[0]?.startsWith('_')
  )
  const dealt = (h: SimHit) => {
    const d = damage?.(h)
    return d !== undefined && Number.isFinite(d) && d > 0 ? d : 0
  }
  const out: RotationConditions = {}

  const cryoMembers = members.filter((k) => getCharEle(k) === 'cryo').length
  if (members.length >= 4 && cryoMembers >= 2) {
    let cryoFrames = 0
    const log = sim.auras
    if (log?.length) {
      for (const [i, e] of log.entries()) {
        const start = Math.max(from, e.t)
        const end = Math.min(to, log[i + 1]?.t ?? to)
        if (end > start && ('cryo' in e.auras || 'frozen' in e.auras))
          cryoFrames += end - start
      }
    } else {
      const track = tracks.find(
        (x) =>
          x.owner === 'team' && x.path.join('.') === 'resonance.ShatteringIce'
      )
      for (const seg of track?.segments ?? [])
        if (seg.value) cryoFrames += seg.end - seg.start
    }
    let on = 0
    let total = 0
    const byMember = new Map<
      CharacterKey,
      { hits: number; onHits: number; on: number; total: number }
    >()
    for (const h of inRotation) {
      if (h.tag === 'other') continue
      const resonance = h.states?.some(
        (s) => s.path.join('.') === 'resonance.ShatteringIce' && s.value
      )
      const member = byMember.get(h.characterKey) ?? {
        hits: 0,
        onHits: 0,
        on: 0,
        total: 0,
      }
      byMember.set(h.characterKey, member)
      const weight = h.weight ?? 1
      member.hits += weight
      if (resonance) member.onHits += weight
      const d = dealt(h)
      if (!d) continue
      total += d
      member.total += d
      if (resonance) {
        on += d
        member.on += d
      }
    }
    const perMember = members.flatMap((characterKey) => {
      const m = byMember.get(characterKey)
      return m && m.hits > 0
        ? [
            {
              characterKey,
              hits: m.onHits / m.hits,
              ...(m.total > 0 && { damage: m.on / m.total }),
            },
          ]
        : []
    })
    out.cryo = {
      time: Math.min(1, cryoFrames / sim.frames),
      ...(total > 0 && { damage: on / total }),
      ...(perMember.length > 0 && { members: perMember }),
    }
  }

  const stacksTrack = tracks.find(
    (x) => x.owner === 'team' && x.path.join('.') === 'reaction.polestarStacks'
  )
  if (stacksTrack?.segments.some((s) => +s.value > 0)) {
    const fieldTrack = tracks.find(
      (x) => x.owner === 'team' && x.path.join('.') === 'reaction.oppInsidePole'
    )
    const upSegments = (fieldTrack ?? stacksTrack).segments.filter((seg) =>
      fieldTrack ? seg.value : +seg.value > 0
    )
    const up = upSegments.reduce((n, seg) => n + seg.end - seg.start, 0)
    let stackFrames = 0
    let weighted = 0
    for (const seg of stacksTrack.segments) {
      const n = +seg.value
      if (!(n > 0)) continue
      stackFrames += seg.end - seg.start
      weighted += n * (seg.end - seg.start)
    }
    let dmg = 0
    let dmgStacks = 0
    const byMember = new Map<
      CharacterKey,
      {
        hits: number
        upHits: number
        stackHits: number
        stacks: number
        dmg: number
        dmgStacks: number
      }
    >()
    // (the hits it boosts: Cryo, Electro and Stellar-Conduct)
    for (const h of inRotation) {
      if (
        h.tag !== 'directStellarConduct' &&
        h.element !== 'cryo' &&
        h.element !== 'electro'
      )
        continue
      if (h.tag === 'other' && h.path[0] === 'reaction') continue
      const n = +(segmentAt(stacksTrack, h.t)?.value ?? 0) || 0
      const member = byMember.get(h.characterKey) ?? {
        hits: 0,
        upHits: 0,
        stackHits: 0,
        stacks: 0,
        dmg: 0,
        dmgStacks: 0,
      }
      byMember.set(h.characterKey, member)
      const weight = h.weight ?? 1
      member.hits += weight
      if (upSegments.some((seg) => seg.start <= h.t && h.t < seg.end))
        member.upHits += weight
      if (n > 0) {
        member.stackHits += weight
        member.stacks += weight * n
      }
      const d = dealt(h)
      if (!d) continue
      dmg += d
      dmgStacks += d * n
      member.dmg += d
      member.dmgStacks += d * n
    }
    const perMember = members.flatMap((characterKey) => {
      const m = byMember.get(characterKey)
      return m && m.hits > 0
        ? [
            {
              characterKey,
              hits: m.upHits / m.hits,
              ...(m.stackHits > 0 && { stacks: m.stacks / m.stackHits }),
              ...(m.dmg > 0 && { damageStacks: m.dmgStacks / m.dmg }),
            },
          ]
        : []
    })
    out.polestar = {
      time: Math.min(1, up / sim.frames),
      stacks: stackFrames > 0 ? weighted / stackFrames : 0,
      ...(dmg > 0 ? { damageStacks: dmgStacks / dmg } : {}),
      bonus: members.flatMap((characterKey) => {
        const stacks = polestarBonus[characterKey] ?? 0
        return stacks > 0 ? [{ characterKey, stacks }] : []
      }),
      ...(perMember.length > 0 && { members: perMember }),
    }
  }
  return out
}

/** A gain on a member's Energy row: particles, or flat Energy a weapon, set or kit gives */
export type EnergyArrival = EnergyGauge['arrivals'][number]

/** Gains landing within 2 frames of each other, as one mark (one would hide the other) */
export function groupArrivals(arrivals: readonly EnergyArrival[]) {
  const groups: EnergyArrival[][] = []
  for (const arrival of arrivals) {
    const group = groups.at(-1)
    if (group && arrival.frame - group[0].frame <= 2) group.push(arrival)
    else groups.push([arrival])
  }
  return groups
}

const WEAPON_KEYS: ReadonlySet<string> = new Set(allWeaponKeys)
const SET_KEYS: ReadonlySet<string> = new Set(allArtifactSetKeys)

type GearRef = { owner: string; path: string[] }

/**
 * Keep only kit/team entries and entries for gear the shown builds actually hold: a run's attacks
 * include states/limits for candidate gear from the replay, while the timeline plays only the
 * shown builds.
 */
function filterHeldRefs<T extends GearRef>(
  list: readonly T[] | undefined,
  held: Partial<Record<CharacterKey, SimGear>> | undefined
) {
  if (!list?.length) return []
  return list.filter((entry) => {
    if (entry.owner === 'team') return true
    const gear = held?.[entry.owner as CharacterKey]
    const key = entry.path[0]
    if (!gear || !key) return true
    if (WEAPON_KEYS.has(key)) return gear.weapon === key
    if (SET_KEYS.has(key)) return !!gear.sets?.[key]
    return true
  })
}

const isGearRef = (entry: GearRef) =>
  entry.owner !== 'team' &&
  (WEAPON_KEYS.has(entry.path[0]) || SET_KEYS.has(entry.path[0]))

/**
 * An attack's key, with its buff states and limits for the held gear (`anyGear`: with no gear's),
 * its stat snapshots' and reaction contributors' too: a timeline hit is priced by the run's attack
 * with the same key
 */
export function attackKey(
  attack: TeamOptAttack,
  held?: Partial<Record<CharacterKey, SimGear>>,
  anyGear = false
) {
  const refs = <T extends GearRef>(list: readonly T[] | undefined) =>
    anyGear
      ? (list ?? []).filter((entry) => !isGearRef(entry))
      : filterHeldRefs(list, held)
  const stateKeys = (list: TeamOptAttack['states']) =>
    refs(list)
      .map((s) => `${s.owner}|${s.path.join('.')}=${s.value}`)
      .sort()
  const {
    hits,
    limits,
    states,
    statSnapshots,
    reactionContributorStates,
    ...rest
  } = attack
  return JSON.stringify({
    ...rest,
    states: stateKeys(states),
    limits: refs(limits)
      .map(
        (l) =>
          `${l.owner}|${l.path.join('.')}=${l.hits <= 0 ? '0' : (l.hits / (hits || 1)).toFixed(3)}`
      )
      .sort(),
    statSnapshots: statSnapshots
      ?.filter(({ buff }) => !buff || refs([buff]).length)
      .map((snapshot) => ({ ...snapshot, states: stateKeys(snapshot.states) })),
    reactionContributorStates:
      reactionContributorStates &&
      Object.fromEntries(
        Object.entries(reactionContributorStates).map(([ck, list]) => [
          ck,
          stateKeys(list),
        ])
      ),
  })
}
