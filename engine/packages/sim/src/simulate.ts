import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { InnateAura } from '@genshin-optimizer/gi/db'
import { isHitlag } from './buffWindows'
import { createEnergyPlan } from './energyWait'
import { ENLIGHTENED_CHARACTERS, grandAccordSwitches } from './enlightened'
import { Health } from './health'
import { sampleKitMeters } from './kitMeters'
import { kitModels } from './kits'
import { hitsWithin } from './lastRotation'
import type { ParsedRotation } from './parse'
import { parseRotation } from './parse'
import type { PlayerSkill } from './playerSkill'
import { rotationRandom } from './random'
import type { AuraTrace } from './reactionTables'
import { createSimCore } from './simCore'
import { createSimPlay } from './simPlay'
import { createSimSnapshots } from './simSnapshots'
import { createSimTimeline } from './simTimeline'
import type { OnTime, StringPresses } from './simTooLate'
import type {
  FrameData,
  RotationReactions,
  SimulationResult,
} from './simulationTypes'
import { particleTravel } from './simulationTypes'
import { likeliest, type PickOutcome } from './skillResets'
import type {
  HitElement,
  KitModel,
  RotationCalculation,
  SimCountedBuff,
  TalentIndices,
} from './types'
import { FPS } from './types'
import { type TeamGear, WornGear } from './wornGear'

/**
 * The members' own buffs their kits play (a probe: each member's Skill, held Skill, Burst and
 * Normals), per team. The rotation decides these: one it never turns on is off, as it is outside
 * its windows when it does, whatever the loadouts' conditionals say.
 */
const KIT_BUFFS_KEPT = 256
const kitBuffCache = new Map<
  string,
  { owner: CharacterKey; path: string[] }[]
>()

function kitBuffs(
  members: CharacterKey[],
  constellations: Partial<Record<CharacterKey, number>>,
  elements: Partial<Record<CharacterKey, HitElement>>,
  kits: Partial<Record<CharacterKey, KitModel>>,
  innateAura: SimulationRequest['innateAura']
) {
  // (only the shipped kits: a test's own kit records what it plays)
  if (!members.every((m) => kits[m] === kitModels[m])) return []
  const key = JSON.stringify([
    members,
    members.map((m) => constellations[m] ?? 0),
    members.map((m) => elements[m]),
    innateAura ?? null,
  ])
  const cached = kitBuffCache.get(key)
  if (cached) return cached
  const names = members.map((characterKey) => ({
    characterKey,
    name: characterKey,
  }))
  const text = members
    .filter((m) => kits[m])
    .flatMap((m) => [`${m} E Q N3`, `${m} hE`])
    .join(' -> ')
  const refs: { owner: CharacterKey; path: string[] }[] = []
  if (text) {
    try {
      const probe = simulateWith(
        {
          rotation: parseRotation(text, names),
          members,
          constellations,
          elements,
          kits,
          repeats: 1,
          keep: 'all',
          innateAura,
        },
        true
      )
      const known = new Set<string>()
      for (const b of [
        ...probe.buffWindows,
        ...probe.countedBuffs,
        ...probe.hits.flatMap((h) => h.states ?? []),
      ]) {
        const owner = b.owner as CharacterKey
        if (!members.includes(owner) || b.path[0] !== owner) continue
        if (b.path[1]?.startsWith('_')) continue
        const k = JSON.stringify(b.path)
        if (known.has(k)) continue
        known.add(k)
        refs.push({ owner, path: b.path })
      }
    } catch {
      // (a probe that cannot play: no buffs are declared, as before)
    }
  }
  kitBuffCache.set(key, refs)
  if (kitBuffCache.size > KIT_BUFFS_KEPT)
    kitBuffCache.delete(kitBuffCache.keys().next().value!)
  return refs
}

/** What `simulateRotation` plays: the rotation, the team and the simulation's settings */
export interface SimulationRequest {
  rotation: ParsedRotation
  members: CharacterKey[]
  constellations: Partial<Record<CharacterKey, number>>
  elements: Partial<Record<CharacterKey, HitElement>>
  reactions?: RotationReactions
  repeats?: number
  /**
   * Benchmarks retain the same complete fixed-loop interval as the native reference. 'play': every
   * rotation and the opener played before them, from the fight's start (what a timeline shows)
   */
  keep?: 'middle' | 'all' | 'last2' | 'play'
  /** With `keep: 'last2'`, the rotations kept: 2 unless a whole Burst cycle needs more */
  keepLast?: number
  /**
   * Each of the rotation's copies (`everyNthBursts`) a rotation of its own: kept, counted and
   * marked one by one, as repeats are (a steady play of 4 written rotations, Bursts every Nth)
   */
  countCopies?: boolean
  kits?: Partial<Record<CharacterKey, KitModel>>
  /**
   * Frames spent swapping, with the previous member still on field (KQM's standard: 12). A swap
   * waits on the server, so this is where ping goes (gcsim: frames = ping ms × 2 × 60 / 1000);
   * other actions are not delayed by it.
   */
  swapFrames?: number
  /**
   * How the rotation is played: every input on its earliest frame (Pro, the default), or later at
   * each input as people play (`playerSkill.ts`)
   */
  playerSkill?: PlayerSkill
  /** `playedOnTime` of this request, when several plays share it */
  onTime?: () => OnTime
  target?: { radius: number; distance: number; maxHp?: number }
  /** The members' artifact sets (pieces), for set effects the simulation plays (Thundering Fury) */
  gear?: TeamGear | WornGear
  calculate?: RotationCalculation
  /** Each member's HP at the start, as a share of Max HP (kqmsim's start_hp%; unset: full) */
  startHp?: Partial<Record<CharacterKey, number>>
  /**
   * Each member's talent levels as the formulas count them (`total.<talent>Index`: the level − 1,
   * constellation and team boosts in): what kits read of them without `calculate`
   */
  talents?: Partial<Record<CharacterKey, TalentIndices>>
  random?: () => number
  /** Each Skill hit's own draw for its Sacrificial weapon; none: open until noticed (`pickReset`) */
  sacrificialRandom?: () => number
  /** Which way the Sacrificial resets fell, each time the play notices (default: the likeliest) */
  pickReset?: PickOutcome
  /** Disable Composed for the ER calculation that assumes no resets. */
  sacrificial?: boolean
  /** Debugging: the reaction engine's aura trace (see `AuraTrace`) */
  auraTrace?: (entry: AuraTrace) => void
  /** Record the enemy's auras over time (`SimulationResult.auras`), for a timeline */
  auraTimeline?: boolean
  recordFrames?: boolean
  /** Sample display gauges for the rotation timeline. Defaults to true. */
  recordMeters?: boolean
  /**
   * Player-edited timing: frames until the next action, by the action's position in the written
   * rotation (its actions in order). Hits keep their own timing; everything after shifts.
   */
  frameOverrides?: Partial<Record<number, number>>
  /** Player-edited character frame data, by member and `actionFrameKey` */
  frameData?: FrameData
  /**
   * The opener is the first rotation (played in place of the rotation's first copy) and counted
   * with the rest, as rotations counted from the start are. Otherwise it is played before the
   * rotations and not counted (a setup for the loop)
   */
  openerCounted?: boolean
  /**
   * Opening ER estimates take the fallback for optional Bursts: everywhere, or in the opener only
   * ('opener': from no Energy, the rotations after it play them as the counted play does)
   */
  skipOptionalBursts?: boolean | 'opener'
  /** The enemy can't be frozen (see `ReactionOptions.freezeImmune`) */
  freezeImmune?: boolean
  /** The enemy's own element (see `ReactionOptions.innateAura`) */
  innateAura?: InnateAura
  /** Each Normal Attack string a kit plays: its member and how many hits the whole string has */
  normalStrings?: (characterKey: CharacterKey, length: number) => void
  /**
   * Frames each of a member's Bursts waits for its Energy once it is otherwise ready, by its
   * Burst attempts in the order they come (the opener's first; one `energySkips` leaves out is
   * one): the energy timeline's replay
   */
  energyWaits?: Partial<Record<CharacterKey, number[]>>
  /**
   * How many times each of a member's Bursts has its member use its Skill again first, a Burst
   * short of Energy with none on its way (`energyWaits`' order): the energy timeline's replay
   */
  energySkills?: Partial<Record<CharacterKey, number[]>>
  /**
   * The Burst attempts (`energyWaits`' order) whose optional Burst ("Q?") is left out as not
   * ready, short of Energy: the energy timeline's replay
   */
  energySkips?: Partial<Record<CharacterKey, number[]>>
}

/**
 * Plays a parsed rotation frame by frame with the members' kits: each action starts when the
 * previous one can be cancelled into it, periodic and triggered damage is scheduled, buffs are
 * windows in time. The rotation is played three times back to back and the middle one is kept,
 * so what carries over from the previous rotation (a summon still ticking, a buff still up) is
 * counted as it is in practice.
 */
export function simulateRotation(request: SimulationRequest): SimulationResult {
  return simulateWith(request, false)
}

/** The same rotation with each input on its earliest frame, played once and only when asked for */
export function playedOnTime(request: SimulationRequest) {
  let result: OnTime | undefined
  return () => {
    if (result) return result
    const strings: StringPresses = new Map()
    const sim = simulateWith(
      {
        ...request,
        playerSkill: undefined,
        keep: 'play',
        reactions: undefined,
        random: undefined,
        sacrificialRandom: undefined,
        pickReset: undefined,
        normalStrings: undefined,
        auraTrace: undefined,
        auraTimeline: undefined,
        recordFrames: false,
        recordMeters: false,
      },
      false,
      strings
    )
    result = { sim, strings }
    return result
  }
}

/**
 * `simulateRotation`, or the kit buff probe's run (`probing`: its kits' buffs are not probed), or
 * the one on time (`strings`: where it notes them)
 */
function simulateWith(
  request: SimulationRequest,
  probing: boolean,
  strings?: StringPresses
): SimulationResult {
  const {
    rotation,
    members,
    constellations,
    elements,
    reactions: reactionsOption,
    repeats: repeatsAsked = 3,
    keep = 'middle',
    kits = kitModels,
    gear = {},
    calculate,
    startHp,
    talents,
    swapFrames = 12,
    playerSkill,
    onTime = playedOnTime(request),
    target = { radius: 2, distance: 2.4 },
    random = rotationRandom(0),
    sacrificialRandom,
    pickReset = likeliest,
    sacrificial = true,
    auraTrace,
    auraTimeline,
    recordFrames = auraTimeline ?? false,
    recordMeters = true,
    frameOverrides = {},
    frameData = {},
    openerCounted = false,
    countCopies = false,
    keepLast = 2,
    skipOptionalBursts = false,
    freezeImmune = false,
    innateAura,
    normalStrings,
    energyWaits,
    energySkills,
    energySkips,
  } = request
  // (at least one rotation: none would divide by zero)
  const repeats = Math.max(1, Math.floor(repeatsAsked) || 1)
  // (each of `everyNthBursts`' copies a rotation: where each after the first starts)
  const copies =
    countCopies && (rotation.copies?.length ?? 0) > 1
      ? rotation.copies
      : undefined
  const copyAt = new Map(copies?.slice(1).map((c, n) => [c.start, n + 1]))
  const openerPlays =
    openerCounted && !!rotation.opener?.some((s) => s.actions.length)
  /** The rotations played: each repeat's copies, the counted opener one of them */
  const rotations =
    (copies?.length ?? 1) * repeats -
    (openerPlays ? (copies?.length ?? 1) - 1 : 0)
  const lastN = Math.max(1, Math.floor(keepLast) || 2)
  const worn = WornGear.of(gear)
  const timeline = createSimTimeline({
    auraTimeline,
    auraTrace,
    constellations,
    elements,
    freezeImmune,
    innateAura,
    kits,
    members,
    gear: worn,
    pickReset,
    reactions: reactionsOption,
    rotation,
  })
  const {
    applicationLog,
    auraLog,
    failedAt,
    hits,
    live,
    notes,
    reactions,
    resources,
    runUntil,
    states,
    tried,
    unsupported,
    warnings,
    windows,
  } = timeline
  const snapshots = createSimSnapshots(timeline, { calculate, talents })
  const { calculateAt } = snapshots
  const hasShard = (
    actions: readonly {
      shard?: unknown
      otherwise?: readonly { shard?: unknown; otherwise?: unknown[] }[]
    }[]
  ): boolean =>
    actions.some(
      (a) =>
        !!a.shard || (!!a.otherwise && hasShard(a.otherwise as typeof actions))
    )
  const travel = particleTravel(frameData)
  const core = createSimCore(timeline, snapshots, {
    calculate,
    constellations,
    elements,
    gear: worn,
    kits,
    manualShards: [...rotation.steps, ...(rotation.opener ?? [])].some((s) =>
      hasShard(s.actions)
    ),
    members,
    normalStrings,
    particleTravel: travel,
    random,
    sacrificial,
    sacrificialRandom,
    swapFrames,
    target,
  })
  const { ctxAt, gearFx } = core

  // (before the kits start, so they can set what depends on their starting HP; without the team's
  // stats only Bond of Life is kept, in Max HP units, as kits play by it)
  live.healthTracked = !!calculate
  live.health = calculate
    ? new Health(
        (member) =>
          calculateAt(live.healthFrame, member, ['total', 'hp']) ?? Number.NaN,
        (member) => startHp?.[member]
      )
    : new Health(() => 1)
  for (const member of members) live.health.ratio(member)
  core.health.showStart()
  for (const member of members) {
    const ctx = ctxAt(0, member)
    if (member.startsWith('Traveler')) {
      // Native TravelerStoryBuffs defaults to all completed quests/resonances.
      for (const name of [
        'bonusCanned',
        'bonusSkirk1',
        'bonusSkirk2',
        'bonusSkirk3',
        'lockedPassive',
        ...['anemo', 'geo', 'electro', 'dendro', 'hydro', 'pyro', 'cryo'].map(
          (e) => `traveler${e}`
        ),
      ])
        ctx.state(member, ['Traveler', name], 'on')
      ctx.note(
        'Traveler: story quest bonuses and all elemental resonances are assumed unlocked.'
      )
    }
    // Enlightenment quest done (as gcsim/kqmsim take quest upgrades): its upgraded kit
    if (ENLIGHTENED_CHARACTERS.includes(member))
      ctx.state(member, [member, 'lockEnlightened'], 'on')
    kits[member]?.onStart?.(ctx, states.get(member))
  }
  if (recordMeters) sampleKitMeters(timeline, core, members, kits)
  const player = createSimPlay(timeline, core, {
    recordFrames,
    energy: createEnergyPlan({ energyWaits, energySkills, energySkips }),
    frameData,
    frameOverrides,
    keep,
    keepLast: lastN,
    kits,
    members,
    onTime,
    repeats: rotations,
    rotation,
    skipOptionalBursts: (opener) =>
      skipOptionalBursts === true ||
      (skipOptionalBursts === 'opener' && opener),
    strings,
    swapFrames,
    playerSkill,
  })
  const {
    actionData,
    actions,
    bounds,
    flat,
    leftOut,
    nightsoulSpans,
    openerFlat,
    optionalSkills,
    play,
    recordOmittedBursts,
    skillUses,
    skippedOptionalBursts,
    stalled,
    swaps,
    unledCharges,
    waits,
  } = player

  /** Where each written rotation of a repeat starts among its actions */
  const starts = rotation.copies?.map((c) => c.start) ?? [0]
  /** The rotation's repeats from the `first`th (their copies each a rotation, when counted so) */
  const playRepeats = (first: number) => {
    let r = bounds.length
    for (let n = first; n < repeats; n++) {
      bounds.push(live.now)
      recordOmittedBursts(
        copies ? (copies[0].omittedOptionalBursts ?? {}) : undefined
      )
      // (a "while" block's next round goes back: a copy starts only once)
      for (let i = 0, reached = -1; i < flat.length; ) {
        live.rotation =
          n * starts.length + starts.filter((start) => start <= i).length - 1
        const copy = i > reached ? copyAt.get(i) : undefined
        reached = Math.max(reached, i)
        if (copy !== undefined) {
          bounds.push(live.now)
          recordOmittedBursts(copies?.[copy]?.omittedOptionalBursts ?? {})
          r++
        }
        i = play(flat, i, r, false) ?? i + 1
      }
      r++
    }
  }
  if (openerCounted && openerFlat.length) {
    // the opener as the first rotation, counted: the rotation's copies after it
    bounds.push(live.now)
    for (let i = 0; i < openerFlat.length; )
      i = play(openerFlat, i, 0, true) ?? i + 1
    playRepeats(1)
  } else {
    // the opener: once, before the first loop (its effects carry into the loops)
    for (let i = 0; i < openerFlat.length; )
      i = play(openerFlat, i, -1, true) ?? i + 1
    playRepeats(0)
  }
  bounds.push(live.now)
  // what is still scheduled lands (a summon's last ticks), up to 30 s after the last action
  runUntil(live.now + 30 * FPS)
  live.resourcePolling = false
  gearFx.end(live.now + 30 * FPS)

  // hits counted per buff (Illuga's Songs, Zibai's C1): their extra hits first, then the cover
  let all = [...hits].sort((a, b) => a.t - b.t)
  for (const m of members) {
    const kit = kits[m]
    if (!kit?.countedBuffs) continue
    const { extraHits } = kit.countedBuffs(all, constellations[m] ?? 0, members)
    if (extraHits.length) all = [...all, ...extraHits].sort((a, b) => a.t - b.t)
  }
  // the rotations counted: all, the last two (past the start, the steady pace), or the second
  const keptLoop = Math.min(1, rotations - 1)
  const whole = keep === 'all' || keep === 'play'
  const start =
    keep === 'play'
      ? 0
      : bounds[
          keep === 'all'
            ? 0
            : keep === 'last2'
              ? Math.max(0, rotations - lastN)
              : keptLoop
        ]
  const end = bounds[whole || keep === 'last2' ? rotations : keptLoop + 1]
  const { hits: kept, index: keptIndex } = hitsWithin(all, start, end)
  const countedBuffs: SimCountedBuff[] = []
  for (const m of members) {
    const kit = kits[m]
    if (!kit?.countedBuffs) continue
    for (const buff of kit.countedBuffs(all, constellations[m] ?? 0, members)
      .buffs) {
      const hits = new Set<number>()
      for (const i of buff.hits) {
        const mapped = keptIndex.get(i)
        if (mapped !== undefined) hits.add(mapped)
      }
      if (hits.size) countedBuffs.push({ ...buff, hits })
    }
  }
  for (const m of unsupported)
    warnings.push(`${m}: no kit model yet (their actions were skipped)`)
  let auras: SimulationResult['auras']
  let applications: SimulationResult['applications']
  if (auraTimeline) {
    // (the engine follows the hits: played on to the end, so the last auras run out)
    reactions.burningAt?.(end)
    applications = applicationLog.filter((a) => a.t >= start && a.t <= end)
    const before = auraLog.filter((a) => a.t <= start).pop()
    auras = [
      { t: start, auras: before?.auras ?? {} },
      ...auraLog.filter((a) => a.t > start && a.t < end),
    ]
  }
  const keptFrom = whole
    ? 0
    : keep === 'last2'
      ? Math.max(0, rotations - lastN)
      : keptLoop
  const keptTo = whole || keep === 'last2' ? rotations : keptLoop + 1
  const keptResources = resources.filter((w) => w.end > start && w.start < end)
  const keptOut = whole
    ? leftOut
    : leftOut.filter((o) => o.rotation >= keptFrom && o.rotation < keptTo)
  return {
    ...(auras && { auras, applications }),
    hits: kept,
    ...(tried.length && {
      tried: tried.filter((h) => h.t >= start && h.t < end),
    }),
    frames: end - start,
    start,
    rotationStarts: bounds.slice(keptFrom, keptTo),
    ...(travel && { particleTravel: travel }),
    rotationFrames: bounds.slice(1, rotations + 1).map((b, i) => b - bounds[i]),
    buffWindows: windows,
    countedBuffs,
    simOnlyBuffs: [
      ...members.flatMap((m) =>
        (kits[m]?.simOnlyBuffs?.(constellations[m] ?? 0, members) ?? []).map(
          (path) => ({
            owner: m,
            path,
          })
        )
      ),
      ...grandAccordSwitches(members),
      ...(probing
        ? []
        : kitBuffs(members, constellations, elements, kits, innateAura)),
    ],
    nightsoulSpans,
    ...(keptResources.length > 0 && { resources: keptResources }),
    hitlagEvents: all.filter(isHitlag),
    notes: [...notes],
    warnings,
    ...(keptOut.length && { leftOut: keptOut }),
    ...(keep === 'play' && failedAt.length && { failedAt }),
    ...(unledCharges.length && { unledCharges }),
    unsupported,
    actions: actions.filter((a) => a.start >= start && a.start < end),
    waits: waits.filter((a) => a.start >= start && a.start < end),
    skillUses: skillUses.filter((u) => u.t >= start && u.t < end),
    optionalSkills: optionalSkills.filter(
      (s) =>
        (keep === 'play' || s.rotationStart >= start) && s.rotationStart < end
    ),
    skippedOptionalBursts: skippedOptionalBursts.filter(
      (s) => s.t >= start && s.t < end
    ),
    swaps: swaps.filter((w) => w.start >= start && w.start < end),
    stalls: stalled
      .filter((w) => w.t >= start && w.t < end)
      .reduce<Record<string, number>>((out, w) => {
        out[w.label] = (out[w.label] ?? 0) + w.frames
        return out
      }, {}),
    stallSpans: stalled.filter((w) => w.t >= start && w.t < end),
    actionData,
  }
}
