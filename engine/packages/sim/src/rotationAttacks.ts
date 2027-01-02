import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import type { InputPremodKey } from '@genshin-optimizer/gi/wr-types'
import {
  type BuffChanges,
  type BuffRef,
  type BuffValues,
  buffStates,
  collectBuffRefs,
  ValueLists,
} from './buffStates'
import { refKey, type WindowEnd } from './buffWindows'
import { GEAR_KEYS } from './gearEffects'
import { isTakenLive, liveSnapshotRefs } from './liveSnapshots'
import { isTotalOf } from './ownerSnapshots'
import type { SimulationResult } from './simulationTypes'
import { StateLists } from './stateLists'
import type { SimBuffOwner, SimHit } from './types'

/** gcsim's Lunar / Stellar Swirl contributor multipliers, by rank */
export const REACTION_NAMES: Record<string, string> = {
  vaporize: 'Vaporize',
  melt: 'Melt',
  aggravate: 'Aggravate',
  spread: 'Spread',
}

/** The kit and team buffs the simulation decides (`TeamOpt.rotationBuffs`) */
export function rotationBuffs(sim: SimulationResult) {
  const refs: BuffRef[] = []
  const known = new Set<string>()
  for (const { result } of sim.samples ?? [{ result: sim }])
    collectBuffRefs(result, refs, known)
  return refs.filter(({ path }) => !GEAR_KEYS.has(path[0]))
}

/**
 * The owners' snapshots (`SimBuffWindow.snapshot`) each member takes at a frame, as a hit of theirs
 * landing then would (with every buff's state captured): what a timeline's moment shows of their
 * stats, as the damage then takes them
 */
export function momentSnapshots(
  sim: SimulationResult,
  t: number,
  onField: CharacterKey,
  members: readonly CharacterKey[]
): Partial<Record<CharacterKey, NonNullable<TeamOptAttack['statSnapshots']>>> {
  const { stateAt, givenSnapshots } = buffStates(sim)
  const out: Partial<
    Record<CharacterKey, NonNullable<TeamOptAttack['statSnapshots']>>
  > = {}
  for (const characterKey of members) {
    const hit: SimHit = {
      t,
      characterKey,
      onField,
      path: ['_moment'],
      tag: 'other',
      element: 'physical',
      label: '',
    }
    const { snapshots } = givenSnapshots(hit, stateAt(characterKey, t))
    if (snapshots.length)
      out[characterKey] = snapshots.map(({ t: _, states = [], ...s }) => ({
        ...s,
        states,
      }))
  }
  return out
}

/**
 * The state each buff the simulation decides is in for most of the rotation's damage (by hits),
 * among the hits it covers: the team's own conditional is set to it, so the buff shows on in
 * Team Optimize, and the attacks outside it turn it off.
 */
export function rotationBuffDefaults(
  sim: SimulationResult
): (BuffRef & { value: string })[] {
  const refs: BuffRef[] = []
  const indexOf = new Map<string, number>()
  const weights: Map<string, number>[] = []
  for (const { result, probability } of sim.samples ?? [
    { result: sim, probability: 1 },
  ]) {
    const { refs: sampleRefs, ownStates, stateOfHit } = buffStates(result)
    const indices = sampleRefs.map((ref) => {
      const key = refKey(ref)
      const found = indexOf.get(key)
      if (found !== undefined) return found
      indexOf.set(key, refs.length)
      refs.push(ref)
      weights.push(new Map())
      return refs.length - 1
    })
    result.hits.forEach((hit, index) => {
      if (hit.path[0].startsWith('_') || hit.damage === false) return
      stateOfHit(hit.characterKey, hit.t, index, ownStates(hit)).forEach(
        (state, i) => {
          const weight = weights[indices[i]]
          if (state)
            weight.set(
              state,
              (weight.get(state) ?? 0) + probability * (hit.weight ?? 1)
            )
        }
      )
    })
  }
  return refs.flatMap((ref, i) => {
    const best = [...weights[i]].sort((a, b) => b[1] - a[1])[0]
    return best ? [{ ...ref, value: best[0] }] : []
  })
}

type HitAttacks = Map<SimHit, { characterKey: CharacterKey; index: number }>
/** What an attack is apart from its hits: equal for the same attack of two samples */
const mergeKey = (
  member: string,
  {
    hits: _,
    states,
    limits,
    statSnapshots,
    reactionContributorStates,
    ...attack
  }: TeamOptAttack,
  lists: StateLists
) =>
  JSON.stringify([
    member,
    attack,
    lists.numberOf(states),
    lists.numberOf(limits),
    statSnapshots?.map(({ states, ...snapshot }) => [
      snapshot,
      lists.numberOf(states),
    ]),
    contributorsKey(reactionContributorStates, lists),
  ])

const contributorsKey = (
  states: TeamOptAttack['reactionContributorStates'],
  lists: StateLists
) =>
  states
    ? Object.entries(states)
        .map(([member, list]) => `${member}:${lists.numberOf(list)}`)
        .join()
    : ''

/**
 * Samples' attacks as one list: an attack the same in several samples is one, its hits by each
 * sample's probability; with `hitAttacks`, every sample's hits' attack in that list
 */
function mergedSamples(
  samples: NonNullable<SimulationResult['samples']>,
  current: Parameters<typeof rotationAttacks>[1],
  declared: BuffRef[],
  explicitGear: boolean,
  hitAttacks?: HitAttacks
): Partial<Record<CharacterKey, TeamOptAttack[]>> {
  // A buff that exists only in one sample must still be explicitly off in
  // the others, including when the saved loadout/default has it enabled.
  const refs = [...declared]
  const known = new Set(declared.map(refKey))
  // (samples whose resets fell alike are one play: its attacks worked out once)
  const plays = new Map<SimulationResult, number>()
  for (const { probability, result } of samples)
    plays.set(result, (plays.get(result) ?? 0) + probability)
  for (const result of plays.keys()) collectBuffRefs(result, refs, known)
  const shared = new PlayLists(refs, new ValueLists(refs.length))
  const lists = shared.states
  const groups = new Map<
    string,
    { member: CharacterKey; attack: TeamOptAttack; index: number }
  >()
  const hitKeys: [SimHit, string][] = []
  for (const [result, probability] of plays) {
    const own: HitAttacks | undefined = hitAttacks && new Map()
    const attacks = playAttacks(result, {
      current,
      declared: refs,
      hitAttacks: own,
      explicitGear,
      lists: shared,
      allDeclared: true,
    })
    const keysOf: Partial<Record<string, string[]>> = {}
    for (const [member, list] of Object.entries(attacks))
      keysOf[member] = list.map((attack) => {
        const key = mergeKey(member, attack, lists)
        const group = groups.get(key)
        if (group) group.attack.hits += attack.hits * probability
        else
          groups.set(key, {
            member: member as CharacterKey,
            attack: { ...attack, hits: attack.hits * probability },
            index: 0,
          })
        return key
      })
    for (const [hit, at] of own ?? []) {
      const key = keysOf[at.characterKey]?.[at.index]
      if (key !== undefined) hitKeys.push([hit, key])
    }
  }
  const out: Partial<Record<CharacterKey, TeamOptAttack[]>> = {}
  for (const group of groups.values()) {
    group.index = (out[group.member] ??= []).push(group.attack) - 1
  }
  for (const [hit, key] of hitKeys) {
    const group = groups.get(key)
    if (group)
      hitAttacks?.set(hit, { characterKey: group.member, index: group.index })
  }
  return out
}

/**
 * The simulation's attacks as `rotationAttacks` lists them, samples merged, and every hit's
 * attack among them, each sample's hits too: what a figure over all the samples reads a hit's
 * damage from
 */
export function sampledAttacks(
  sim: SimulationResult,
  current?: (owner: SimBuffOwner, path: string[]) => string | undefined,
  explicitGear = false
) {
  const hitAttacks: HitAttacks = new Map()
  const attacks = sim.samples
    ? mergedSamples(sim.samples, current, [], explicitGear, hitAttacks)
    : rotationAttacks(sim, current, [], hitAttacks, explicitGear)
  return { attacks, hitAttacks }
}

/**
 * The simulation as Team Optimize attacks: hits of the same node, member on the field and buff
 * states are one attack; each modelled buff is set on (`states`) or off (a 0-hit `limits` entry)
 * for it, whatever the member's own conditional says.
 */
export function rotationAttacks(
  sim: SimulationResult,
  /**
   * The member's own state of a conditional (its loadout's): an attack only carries the buffs
   * whose state differs from it (on when it is off, off when it is on)
   */
  current?: (owner: SimBuffOwner, path: string[]) => string | undefined,
  declared: BuffRef[] = [],
  /**
   * Filled with each hit's attack (its member's attack at `index`), for a simulation without
   * samples: what a timeline reads a hit's damage from
   */
  hitAttacks?: Map<SimHit, { characterKey: CharacterKey; index: number }>,
  /** Keep simulated gear states independent of defaults derived from the attack list. */
  explicitGear = false,
  /** Zero-damage hits (`damage: false`) get attacks too (their CRIT: Favonius), unless sampled */
  noDamage = false
): Partial<Record<CharacterKey, TeamOptAttack[]>> {
  return sim.samples
    ? mergedSamples(sim.samples, current, declared, explicitGear)
    : playAttacks(sim, {
        current,
        declared,
        hitAttacks,
        explicitGear,
        noDamage,
      })
}

/**
 * A hit's attack as it lands in the running simulation, every buff it knows on or off: `sim` has
 * that hit alone, `endAt` tells the ends of its buff windows so far
 */
export const landingAttack = (
  sim: SimulationResult,
  endAt: WindowEnd
): TeamOptAttack | undefined =>
  playAttacks(sim, {
    current: () => '__timeline__',
    declared: [],
    explicitGear: false,
    endAt,
  })[sim.hits[0].characterKey]?.[0]

/** What plays' attacks take of their buffs' states, by the states: samples have most in common */
interface TakenStates {
  captured: Map<BuffValues, ReturnType<StateLists['on']>>
  switched: Map<BuffValues, Pick<TeamOptAttack, 'states' | 'limits'>>
}

/** The lists of buff states of a play's attacks, or of all samples' with the same buffs */
class PlayLists {
  readonly states: StateLists
  private readonly taken = new Map<string, TakenStates>()

  constructor(
    refs: readonly BuffRef[],
    /** The buffs' values, for several samples (one has its own) */
    readonly values?: ValueLists
  ) {
    this.states = new StateLists(refs)
  }

  /** Those of the plays that say these buffs' states whatever the defaults are */
  takenBy(explicit: readonly boolean[]): TakenStates {
    const key = explicit.map(Number).join('')
    let taken = this.taken.get(key)
    if (!taken) {
      taken = { captured: new Map(), switched: new Map() }
      this.taken.set(key, taken)
    }
    return taken
  }
}

/** One play's attacks (`rotationAttacks`); `lists`: of all the samples it is merged with */
function playAttacks(
  sim: SimulationResult,
  {
    current,
    declared,
    hitAttacks,
    explicitGear,
    noDamage = false,
    lists: shared,
    allDeclared,
    endAt,
  }: {
    current: Parameters<typeof rotationAttacks>[1]
    declared: BuffRef[]
    hitAttacks?: HitAttacks
    explicitGear: boolean
    noDamage?: boolean
    lists?: PlayLists
    /** The simulation has no other buffs than those declared */
    allDeclared?: boolean
    endAt?: WindowEnd
  }
): Partial<Record<CharacterKey, TeamOptAttack[]>> {
  const {
    refs,
    offOnly,
    ownStates,
    stateAt,
    stateOfHit,
    lateAt,
    valuesFrom,
    statesOf,
    withChanges,
    numberOf,
    givenSnapshots,
  } = buffStates(sim, declared, {
    current,
    allDeclared,
    endAt,
    values: shared?.values,
  })
  const groups = new Map<
    string,
    {
      hit: SimHit
      states: BuffValues
      count: number
      contributorStates?: TeamOptAttack['reactionContributorStates']
      /** The simulation's hits it stands for */
      sources: SimHit[]
    }
  >()
  const hasCurrent = current !== undefined
  const explicit = refs.map(
    (ref, i) => explicitGear && !offOnly[i] && GEAR_KEYS.has(ref.path[0])
  )
  // The saved baseline is fixed for this conversion. Resolve it once per buff,
  // since a lookup can read the team database and evaluate gear rules.
  const defaults = refs.map((ref, i) =>
    explicit[i] ? undefined : current?.(ref.owner, ref.path)
  )
  const taken = shared ?? new PlayLists(refs)
  const lists = taken.states
  const { captured: capturedOf, switched } = taken.takenBy(explicit)
  // When `current` gives the caller's baseline conditionals, captured contexts (reaction
  // contributors and stat snapshots) only need entries that differ from that baseline (or
  // explicit gear entries), matching `on`/`off` below. Without `current`, keep every ref so
  // callers evaluating against unknown defaults still turn off simulated buffs.
  const places = refs.map((_, i) => i)
  const capturedStates = (values: BuffValues) => {
    let list = capturedOf.get(values)
    if (!list) {
      const taken = hasCurrent
        ? places.filter(
            (i) =>
              explicit[i] ||
              (values[i] || undefined) !== (defaults[i] || undefined)
          )
        : places
      capturedOf.set(values, (list = lists.on(taken, values)))
    }
    return list
  }
  /** What snapshots a hit has of its own, as one string */
  const snapshotsKey = (hit: SimHit) =>
    hit.statSnapshots?.length ? JSON.stringify(hit.statSnapshots) : ''
  /** The stats a hit snapshots at its cast, by its element and reaction */
  const castStats = new Map<string, InputPremodKey[]>()
  const castStatsOf = ({ element, reaction }: SimHit) => {
    const key = `${element}|${reaction ?? ''}`
    let stats = castStats.get(key)
    if (!stats) {
      stats = (
        [
          'atk',
          'hp',
          'def',
          'eleMas',
          'critRate_',
          'critDMG_',
          'all_dmg_',
          `${element}_dmg_`,
        ] as InputPremodKey[]
      ).filter((stat) => !isTakenLive(stat, reaction))
      castStats.set(key, stats)
    }
    return stats
  }
  /**
   * gcsim's snapshotDelay: a hit whose attacker's buffs changed between its snapshot and its
   * impact takes its offensive stats as they were at the snapshot (enemy debuffs at impact).
   * Hits group by the buffs they snapshotted (`key`), not by the frame.
   */
  const castSnapshots = (
    hit: SimHit,
    index: number,
    states: BuffValues,
    own: BuffChanges
  ) => {
    const { characterKey, snapshotT: t } = hit
    if (t === undefined) return undefined
    const onField = hit.snapshotOnField ?? hit.onField ?? characterKey
    const cast = hit.snapshotStates && valuesFrom(hit.snapshotStates)
    // (a set's or weapon's window written after the snapshot, for frames before it: as it was)
    const late = cast ? lateAt(t, characterKey) : undefined
    let then = cast?.values ?? stateOfHit(characterKey, t, index)
    if (late?.size) {
      const settled = stateOfHit(characterKey, t, index)
      then = withChanges(
        then,
        new Map([...late].map((place) => [place, settled[place]]))
      )
    }
    // (what the sheets give the active member alone goes by who that is, with the same buffs on)
    const sameField = onField === (hit.onField ?? characterKey)
    if (sameField && then === states) return undefined
    // (the hit's own states stand at both times)
    const standing = new Map([...own.keys()].map((p) => [p, states[p]]))
    if (sameField && own.size && withChanges(then, standing) === states)
      return undefined
    const stats = castStatsOf(hit)
    /** (the hit's own states hold at the snapshot too, unless it snapshotted another value) */
    const takenStates = () => {
      if (!cast)
        return own.size ? statesOf(withChanges(then, standing)) : undefined
      const added = [...own].filter(([p]) => !cast.has(p) && !late?.has(p))
      return statesOf(withChanges(then, new Map(added)))
    }
    return {
      key: `${onField}|${stats.join(',')}|${numberOf(then)}|${snapshotsKey(hit)}`,
      snapshots: (): NonNullable<SimHit['statSnapshots']> => {
        const states = takenStates()
        return stats
          .filter(
            (stat) =>
              !hit.statSnapshots?.some(
                (s) =>
                  (!s.characterKey || s.characterKey === characterKey) &&
                  s.stat === stat &&
                  isTotalOf(s.path, stat)
              )
          )
          .map((stat) => ({
            stat,
            path: ['total', stat],
            t,
            onField,
            ...(states && { states }),
          }))
      },
    }
  }
  /** Without a kit's snapshots of what counts as the attack hits */
  const withoutLive = (hit: SimHit): SimHit => {
    const kept = hit.statSnapshots?.filter(
      (s) =>
        !isTakenLive(s.stat, hit.reaction) ||
        !['total', 'premod'].includes(s.path[0]) ||
        (s.characterKey && s.characterKey !== hit.characterKey)
    )
    return kept?.length === hit.statSnapshots?.length
      ? hit
      : { ...hit, statSnapshots: kept?.length ? kept : undefined }
  }
  const count = (source: SimHit, index: number) => {
    if (
      source.path[0].startsWith('_') ||
      (source.damage === false && !noDamage)
    )
      return
    const own = ownStates(source)
    const states = stateOfHit(source.characterKey, source.t, index, own)
    const hit = withoutLive(source)
    const cast = castSnapshots(hit, index, states, own)
    const given = givenSnapshots(source, states)
    const contributorStates = hit.contributors?.length
      ? Object.fromEntries(
          [...new Set(hit.contributors)]
            .slice(0, 4)
            .map((member) => [
              member,
              capturedStates(stateOfHit(member, hit.t, -1, own)),
            ])
        )
      : undefined
    const key = [
      numberOf(states),
      contributorsKey(contributorStates, lists),
      hit.characterKey,
      hit.path.join('.'),
      hit.label,
      hit.element,
      hit.contributors ? JSON.stringify(hit.contributors) : '',
      hit.onField,
      hit.reaction ?? '',
      hit.healing ? JSON.stringify(hit.healing) : '',
      cast?.key ?? snapshotsKey(hit),
      // (grouped by what the owners' snapshots take, not by when their buffs were applied)
      given.key,
      hit.talentMultiplier ?? 1,
      hit.bonusStats ? JSON.stringify(hit.bonusStats) : '',
    ].join('|')
    // (a reaction with contributors stays on its trigger: they roll crit independently before
    // ranking, so a static split of average damage cannot represent the native expectation)
    const weight = source.weight ?? 1
    const group = groups.get(key)
    if (group) {
      group.count += weight
      group.sources.push(source)
      return
    }
    const snapshots = [
      ...(hit.statSnapshots ?? []),
      ...(cast?.snapshots() ?? []),
      ...given.snapshots,
    ]
    groups.set(key, {
      hit:
        cast || given.snapshots.length
          ? { ...hit, statSnapshots: snapshots }
          : hit,
      states,
      count: weight,
      contributorStates,
      sources: [source],
    })
  }
  sim.hits.forEach(count)
  // (no counted buff covers them)
  for (const h of sim.tried ?? []) count(h, -1)
  const liveRefs = liveSnapshotRefs(refs)
  /** The buffs an attack in these states turns on and off (undefined: none) */
  const switchedBy = (states: BuffValues) => {
    let by = switched.get(states)
    if (!by) {
      const on = places.filter(
        (i) => states[i] && (explicit[i] || defaults[i] !== states[i])
      )
      const off = places.filter(
        (i) => !states[i] && (explicit[i] || defaults[i])
      )
      by = {
        ...(on.length && { states: lists.on(on, states) }),
        ...(off.length && { limits: lists.off(off) }),
      }
      switched.set(states, by)
    }
    return by
  }
  const out: Partial<Record<CharacterKey, TeamOptAttack[]>> = {}
  for (const {
    hit,
    states,
    count,
    contributorStates,
    sources,
  } of groups.values()) {
    const attack: TeamOptAttack = {
      path: hit.path,
      hits: Math.round(count * 100) / 100,
      hitMode: 'avgHit',
      element: hit.element,
      ...(hit.talentMultiplier !== undefined
        ? { talentMultiplier: hit.talentMultiplier }
        : {}),
      ...(hit.bonusStats ? { bonusStats: hit.bonusStats } : {}),
      ...(hit.contributors?.length
        ? {
            reactionContributors: [...new Set(hit.contributors)].slice(0, 4),
            reactionContributorStates: contributorStates,
          }
        : {}),
      ...(hit.onField ? { onField: hit.onField } : {}),
      ...(hit.reaction ? { reaction: hit.reaction } : {}),
      ...(hit.healing ? { healing: hit.healing } : {}),
      ...(hit.statSnapshots
        ? {
            statSnapshots: hit.statSnapshots.map((snapshot) => {
              let values = snapshot.states
                ? valuesFrom(snapshot.states).values
                : stateAt(snapshot.characterKey ?? hit.characterKey, snapshot.t)
              // Native attack modifiers stay live even when the attack's base stats snapshot.
              const live =
                ['total', 'premod'].includes(snapshot.path[0]) &&
                (!snapshot.characterKey ||
                  snapshot.characterKey === hit.characterKey)
                  ? liveRefs(snapshot.stat)
                  : []
              let onField = snapshot.onField
              if (
                live.some(
                  ({ index, activeOnly }) =>
                    values[index] !== states[index] ||
                    (activeOnly && states[index] && hit.onField !== onField)
                )
              ) {
                values = withChanges(
                  values,
                  new Map(live.map(({ index }) => [index, states[index]]))
                )
                // (the sheet gives it to the active member: who that is as the attack hits)
                if (
                  live.some(
                    ({ index, activeOnly }) => activeOnly && states[index]
                  )
                )
                  onField = hit.onField ?? onField
              }
              return {
                ...(snapshot.characterKey
                  ? { characterKey: snapshot.characterKey }
                  : {}),
                ...(snapshot.recipient
                  ? { recipient: snapshot.recipient }
                  : {}),
                ...(snapshot.level ? { level: snapshot.level } : {}),
                ...(snapshot.buff ? { buff: snapshot.buff } : {}),
                stat: snapshot.stat,
                path: snapshot.path,
                onField,
                states: capturedStates(values),
              }
            }),
          }
        : {}),
      description: hit.reaction
        ? `${hit.label} (${REACTION_NAMES[hit.reaction]})`
        : hit.label,
      ...switchedBy(states),
    }
    const list = (out[hit.characterKey] ??= [])
    if (hitAttacks)
      for (const source of sources)
        hitAttacks.set(source, {
          characterKey: hit.characterKey,
          index: list.length,
        })
    list.push(attack)
  }
  return out
}
