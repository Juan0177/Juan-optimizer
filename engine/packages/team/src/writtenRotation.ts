import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import {
  everyNthBursts,
  type FrameData,
  firstRotations,
  frameOverrides,
  isSacrificialWeapon,
  keptRotations,
  kitModels,
  lastRotation,
  MAX_LOOPS,
  needsRotationCalculation,
  openerCounted as openerIsCounted,
  parseRotation,
  type RotationAction,
  type RotationCalculation,
  type RotationMember,
  type RotationStep,
  type RotationTimingSettings,
  rotationAttacks,
  rotationSamples,
  type SimBuffOwner,
  type SimGear,
  type SimulationResult,
  STEADY_COUNTED,
  STEADY_REPEATS,
  simulateRotationSamples,
  simulateRotationSamplesAsync,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  InnateAura,
  TeamOpt,
  TeamOptAttack,
  TeamOptKqm,
} from '@genshin-optimizer/gi/db'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { TeamDataOverrides } from './data'
import type { TeamOptMember } from './members'
import { rotationCalculation } from './rotationCalculation'
import { teamRuleConditionals } from './ruleConditionals'
import { tabEnemyFreezeImmune, tabEnemyInnateAura } from './teamEnemy'

/** The written rotation played for KQM builds: each member's attacks per rotation */
export interface KqmPlayed {
  attacks: TeamOpt['attacks']
  /** Seconds per rotation, rounded to 0.1 s for display and saved settings (absent: the team's rotation time) */
  rotationTime?: number
  /** Exact seconds per rotation (unrounded, for rotation search DPS without 0.1 s step noise) */
  exactTime?: number
  energy?: RotationEnergy
  /** The same rotation's pace with Sacrificial resets disabled, when applicable. */
  energyRotationTime?: number
  /** What each rotation waits for to be ready, seconds */
  stalls?: { label: string; seconds: number }[]
  /**
   * Seconds each member is on the field a rotation, as played with the builds' weapons (the ER
   * calculator's field time is from the play without Sacrificial resets, `energyRotationTime`)
   */
  fieldTime?: Partial<Record<CharacterKey, number>>
}

/**
 * What a KQM replay plays the rotation with: the KQM constellations, the builds' weapons and sets
 * (none before any build is found), and the builds' calculation data (for stats and heals the
 * simulation reads)
 */
export interface KqmReplayInput {
  constellations: Partial<Record<CharacterKey, number>>
  gear: Partial<Record<CharacterKey, SimGear>>
  overrides: TeamDataOverrides
  /**
   * The stats the play reads, kept across plays with these same builds (a rotation search's);
   * absent: read anew
   */
  calculate?: RotationCalculation
  /** Given the counted play and the rotations it holds, for a caller that reads more of it */
  onPlay?: (sim: SimulationResult, rotations: number) => void
}

/*
 * A written rotation played as the writer, Team optimize and KQM play it (from its text and
 * saved settings): nothing here reads the page or its storage, so a worker plays it the same way
 */

/**
 * An ER calculator's "Burst: Every 2nd" / "Every 3rd": members whose Burst plays only every Nth
 * rotation (`energySource === 'calculator'`); undefined when every member bursts every rotation.
 * A cadence the calculator filled in from the rotation plays too, as its Energy is counted: an
 * optional "Q?" it counts every 2nd rotation plays every 2nd. One past `MAX_LOOPS` rotations does
 * not: that "Q?" is one its cooldown skips as played already (once in 12.2 rotations), and played
 * again as "every 12th" the rotation would be repeated 12 times over for the same result.
 */
function burstEveryOf(
  energySource: TeamOpt['energySource'] | undefined,
  calculator: TeamOpt['energyCalculator'] | undefined
) {
  if (energySource !== 'calculator' || !calculator) return undefined
  const every = Object.fromEntries(
    Object.entries(calculator.members).map(([k, m]) => {
      const n = m?.burstEvery ?? 1
      return [
        k,
        m?.edited?.includes('burstEvery') || Math.round(n) <= MAX_LOOPS ? n : 1,
      ]
    })
  ) as Partial<Record<CharacterKey, number>>
  return Object.values(every).some((n) => n !== 1) ? every : undefined
}

/** KQM theorycrafting's ER calculator "Burst: Every 2nd / 3rd / Skip" per member */
export function kqmBurstEvery(kqm: TeamOptKqm | undefined) {
  return burstEveryOf(kqm?.energySource, kqm?.energyCalculator)
}

/** Team optimize's ER calculator "Burst: Every 2nd / 3rd / Skip" per member */
export function teamBurstEvery(teamOpt: TeamOpt | undefined) {
  return burstEveryOf(teamOpt?.energySource, teamOpt?.energyCalculator)
}

/** A rotation's saved timing (none: no edits) */
export const parseTiming = (raw: string | null): RotationTimingSettings => {
  try {
    const v = JSON.parse(raw ?? '')
    if (v && typeof v === 'object' && v.edits) return v
  } catch {
    // (none saved)
  }
  return { edits: {} }
}
/** The saved frame data (none: the defaults) */
export const parseFrameData = (raw: string | null): FrameData => {
  try {
    const v = JSON.parse(raw ?? '')
    if (v && typeof v === 'object') return v
  } catch {
    // (none saved)
  }
  return {}
}

/** The team as its members' own builds play it: constellations, elements, weapons and sets */
export function simTeamOf(members: TeamOptMember[], database: ArtCharDatabase) {
  const keys = members.map((m) => m.characterKey)
  return {
    members: keys,
    constellations: Object.fromEntries(
      members.map((m) => [
        m.characterKey,
        (m.isTc
          ? database.buildTcs.get(m.loadoutDatum.buildTcId)?.character
              ?.constellation
          : database.chars.get(m.characterKey)?.constellation) ?? 0,
      ])
    ),
    elements: Object.fromEntries(keys.map((k) => [k, getCharEle(k)])) as never,
    // the members' current sets (for set effects the simulation plays: Thundering Fury)
    gear: Object.fromEntries(
      members.map((m) => {
        const sets: Record<string, number> = {}
        if (m.isTc) {
          const tcSets =
            database.buildTcs.get(m.loadoutDatum.buildTcId)?.artifact.sets ?? {}
          for (const [k, n] of Object.entries(tcSets)) sets[k] = n ?? 0
        } else
          for (const id of Object.values(m.artifactIds)) {
            const setKey = id ? database.arts.get(id)?.setKey : undefined
            if (setKey) sets[setKey] = (sets[setKey] ?? 0) + 1
          }
        const weapon = m.isTc
          ? database.buildTcs.get(m.loadoutDatum.buildTcId)?.weapon
          : database.weapons.get(m.weaponId)
        return [
          m.characterKey,
          { sets, weapon: weapon?.key, refinement: weapon?.refinement },
        ]
      })
    ),
  }
}
/** The team as a simulation plays it: the members' own (`simTeamOf`), or KQM's (`kqmRotationReplay`) */
export type SimTeam = {
  members: CharacterKey[]
  constellations: Partial<Record<CharacterKey, number>>
  elements: ReturnType<typeof simTeamOf>['elements']
  gear: Partial<Record<CharacterKey, SimGear>>
}

/** Automatic opener when only a repeat was written. */
function withoutOpeningBursts(steps: RotationStep[]): RotationStep[] {
  const strip = (actions: RotationAction[]): RotationAction[] => {
    const omittedGroups = new Set(
      actions
        .filter((a) => a.kind === 'burst' && a.group !== undefined)
        .map((a) => a.group)
    )
    return actions.flatMap((a) => {
      if (a.inGroup !== undefined && omittedGroups.has(a.inGroup)) return []
      if (a.kind === 'burst') return strip(a.otherwise ?? [])
      return [{ ...a, optional: true }]
    })
  }
  return steps.flatMap((step) => {
    if (!step.actions.length) return [step]
    const actions = strip(step.actions)
    return actions.length ? [{ ...step, actions }] : []
  })
}

/**
 * The written rotation played frame by frame: its steps, the simulation and each member's attacks
 * (only the buff states that differ from the members' own settings go on the attacks)
 */
function prepareWritten({
  text,
  opener,
  timing,
  frameData,
  team,
  names,
  members,
  database,
  teamId,
  gender,
  openerWarning,
  repeats,
  keep,
  samples,
  calculation,
  calculate,
  current,
  kqm,
  auraTimeline,
  freezeImmune,
  innateAura,
  burstEvery,
  withoutBursts,
  startingEmpty,
  timelineOnly,
  sacrificial = true,
  energyWaits,
}: {
  /** The KQM tab's: its own switches are the states where no attack sets one (`current` absent) */
  kqm?: boolean
  /** Its Bursts left out (a fight that starts with no energy: its first rotation) */
  withoutBursts?: boolean
  /** Prep a non-burst opener if none was written. Check the first loop too when estimating ER. */
  startingEmpty?: 'first' | 'checks'
  /** Only shown on a timeline: no attacks worked out */
  timelineOnly?: boolean
  /** Replay with Composed disabled for an ER target that does not rely on resets. */
  sacrificial?: boolean
  /** Bursts waiting for their Energy (`SimulationRequest.energyWaits`, `replayWithEnergy`) */
  energyWaits?: Partial<Record<CharacterKey, number[]>>
  /** Record the enemy's auras over time (the writer's timeline; never KQM's many replays) */
  auraTimeline?: boolean
  /** The enemy can't be frozen (default: as the tab's enemy is, `tabEnemyFreezeImmune`) */
  freezeImmune?: boolean
  /** The enemy's own element (default: the tab's enemy's, `tabEnemyInnateAura`); null: none */
  innateAura?: InnateAura | null
  /**
   * Members that use their Burst only every Nth rotation (KQM's ER calculator): the written
   * rotation is played N in a row with their Burst in one of them (`loops` in the result)
   */
  burstEvery?: Partial<Record<CharacterKey, number>>
  text: string
  opener: string
  timing: RotationTimingSettings
  frameData: FrameData
  team: SimTeam
  names: RotationMember[]
  members: TeamOptMember[]
  database: ArtCharDatabase
  teamId: string
  gender: GenderKey
  openerWarning: (warning: string) => string
  /**
   * How many times it is played, and which of them count. Default: as KQM counts it, 4 in a row
   * with the last 2 averaged (the pace it keeps: an action not ready again in time waits), the
   * result's `sim` then the last of them (what a timeline shows) and `counted` the 2.
   */
  repeats?: number
  keep?: 'middle' | 'all' | 'last2' | 'play'
  /** Seeded samples of members with random effects (default 64) */
  samples?: number
  /** The builds the simulation's stats and heals are read from (default: the members' own) */
  calculation?: TeamDataOverrides
  /** Those stats already read for these builds (`KqmReplayInput.calculate`) */
  calculate?: RotationCalculation
  /**
   * A conditional's state where no attack sets it (default: the member's or team's own): the
   * buff states an attack carries are the ones that differ from it
   */
  current?: (owner: SimBuffOwner, path: string[]) => string | undefined
}) {
  if (!text.trim()) return undefined
  const rotation = parseRotation(text, names)
  // the opener: the first rotation (counted from the start; else a setup before the loop)
  if (opener.trim()) {
    const parsed = parseRotation(opener, names)
    rotation.opener = parsed.steps
    rotation.warnings.push(...parsed.warnings.map(openerWarning))
  }
  if (withoutBursts) {
    // (a step that was only a Burst is left out: the member is not swapped in for nothing; a
    // Burst's alternative, "Q/N1", is played instead. What is not ready without the Bursts, a
    // Skill their Burst would have reset, is left out rather than waited for, as a player would)
    rotation.steps = withoutOpeningBursts(rotation.steps)
    if (rotation.opener) rotation.opener = withoutOpeningBursts(rotation.opener)
  }
  if (startingEmpty && !rotation.opener?.length)
    rotation.opener = withoutOpeningBursts(rotation.steps)
  if (
    !rotation.steps.length ||
    (startingEmpty === 'first' && !rotation.opener?.length)
  ) {
    const empty: UnplayedRotation = { rotation }
    return { empty }
  }
  // (a Burst every Nth rotation: N written rotations played as one, timing edits kept per copy)
  const nth = burstEvery ? everyNthBursts(rotation, burstEvery) : undefined
  const edits = frameOverrides(rotation, timing.edits)
  const loops = nth?.loops ?? 1
  // (the writer's and Team optimize's own play: the pace it keeps, as KQM counts it, or the first
  // few rotations from the start when chosen)
  const steady = repeats === undefined
  const first = startingEmpty === 'first' ? 1 : firstRotations(timing)
  // (counted from the start, the opener is the first rotation, the rotation's copies after it,
  // unless it is a setup before the start)
  const openerCounted =
    !!rotation.opener?.length &&
    (startingEmpty === 'first' ||
      (startingEmpty === 'checks' && !!first && !opener.trim()) ||
      openerIsCounted(timing))
  /** The written rotations counted from the start (each played copy is `loops` of them) */
  const fromStart =
    first === undefined
      ? undefined
      : openerCounted
        ? 1 + (first - 1) * loops
        : first * loops
  const sampleCount = rotationSamples(
    team.members,
    kitModels,
    samples ?? (steady ? 32 : undefined),
    sacrificial ? team.gear : undefined,
    team.constellations
  )
  const options: Parameters<typeof simulateRotationSamples>[0] = {
    ...team,
    calculate: needsRotationCalculation(team.members, team.gear)
      ? (calculate ??
        rotationCalculation(database, teamId, gender, calculation))
      : undefined,
    rotation: nth?.rotation ?? rotation,
    frameOverrides: nth
      ? Object.fromEntries(
          nth.index.flatMap((written, played) =>
            edits[written] === undefined ? [] : [[played, edits[written]]]
          )
        )
      : edits,
    swapFrames: timing.swapFrames,
    frameData,
    repeats: first ?? (steady ? STEADY_REPEATS : repeats),
    keep:
      keep === 'play' || startingEmpty === 'checks'
        ? 'play'
        : first
          ? 'all'
          : steady
            ? 'last2'
            : keep,
    openerCounted,
    skipOptionalBursts: !!startingEmpty,
    auraTimeline,
    sacrificial,
    ...(energyWaits && { energyWaits }),
    freezeImmune: freezeImmune ?? tabEnemyFreezeImmune(database, teamId, kqm),
    innateAura:
      innateAura === undefined
        ? tabEnemyInnateAura(database, teamId, kqm)
        : (innateAura ?? undefined),
  }
  return { options, sampleCount, finish }

  function finish(sim: ReturnType<typeof simulateRotationSamples>) {
    const own =
      current ??
      ((owner: SimBuffOwner, path: string[]) =>
        (kqm ? kqmConditional : ownConditional)(
          database,
          teamId,
          members,
          owner,
          path
        ))
    const attacksOf = () =>
      timelineOnly
        ? {}
        : rotationAttacks(sim, own, [], undefined, !kqm && !current)
    if (!steady)
      return {
        rotation,
        sim,
        own,
        attacks: attacksOf(),
        counted: undefined,
        loops,
        fromStart,
      }
    const counted = fromStart ?? STEADY_COUNTED * loops
    return {
      rotation,
      // (what the timeline shows: the last of the two counted; the first few, all of them)
      sim: first ? sim : lastRotation(sim),
      own,
      // per rotation: the hits of those counted, averaged
      attacks: perRotation(attacksOf(), counted),
      counted: { sim, rotations: counted, openerCounted },
      loops,
      fromStart,
    }
  }
}

export type WrittenOptions = Parameters<typeof prepareWritten>[0]

interface UnplayedRotation {
  rotation: ReturnType<typeof parseRotation>
  sim?: never
  own?: never
  attacks?: never
  counted?: never
  loops?: never
  fromStart?: never
}

export function simulateWritten(args: WrittenOptions) {
  const prepared = prepareWritten(args)
  if (!prepared) return undefined
  if (prepared.empty) return prepared.empty
  const { options, sampleCount, finish } = prepared
  return finish(simulateRotationSamples(options, sampleCount))
}

/** The samples `writtenEnergy` plays the whole rotation with */
const ENERGY_SAMPLES = 4

/**
 * The written rotation played (`simulateWritten`) and, from the same simulation, the whole play
 * `writtenEnergy` tracks its steady pace over (`play`) when the two are one: a steady play (its
 * last two rotations counted) with no Sacrificial Skill resets (the energy's play has none) and no
 * more samples than the energy's. Played kept whole and cut to its counted rotations
 * (`keptRotations`), it is the steady play exactly. Otherwise `play` is undefined.
 */
export function simulateWrittenWithPlay(args: WrittenOptions): {
  played: ReturnType<typeof simulateWritten>
  play?: SimulationResult
} {
  const prepared = prepareWritten(args)
  if (!prepared) return { played: undefined }
  if (prepared.empty) return { played: prepared.empty }
  const { options, sampleCount, finish } = prepared
  const { members, gear, constellations } = args.team
  const repeats = options.repeats ?? 1
  const shared =
    options.keep === 'last2' &&
    repeats >= 2 &&
    !(
      args.sacrificial !== false &&
      members.some((m) => isSacrificialWeapon(gear[m]?.weapon))
    ) &&
    sampleCount ===
      rotationSamples(
        members,
        kitModels,
        ENERGY_SAMPLES,
        undefined,
        constellations
      )
  if (!shared)
    return { played: finish(simulateRotationSamples(options, sampleCount)) }
  const play = simulateRotationSamples(
    { ...options, keep: 'play' },
    sampleCount
  )
  return { played: finish(keptRotations(play, repeats - 2)), play }
}

export async function simulateWrittenAsync(
  args: WrittenOptions,
  isCancelled: () => boolean
) {
  const prepared = prepareWritten(args)
  if (!prepared) return undefined
  if (prepared.empty) return prepared.empty
  const { options, sampleCount, finish } = prepared
  const sim = await simulateRotationSamplesAsync(
    options,
    sampleCount,
    isCancelled
  )
  return sim && !isCancelled() ? finish(sim) : undefined
}

/** Attacks of `rotations` rotations, per rotation */
export function perRotation(
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>,
  rotations: number
) {
  return Object.fromEntries(
    Object.entries(attacks).map(([k, list]) => [
      k,
      (list ?? []).map((a) => ({ ...a, hits: (a.hits ?? 1) / rotations })),
    ])
  ) as Partial<Record<CharacterKey, TeamOptAttack[]>>
}
/** A played rotation's time per rotation, seconds (as counted: the steady pace) */
export const writtenSeconds = (result: WrittenRotation) =>
  result.counted
    ? result.counted.sim.frames / 60 / result.counted.rotations
    : result.sim
      ? result.sim.frames / 60
      : undefined
/**
 * What the rotation waits for, per rotation as counted (an action not ready in time, or a swap):
 * each wait (its member, its action unless it is a swap, seconds; the longest first) and their
 * sum. Undefined when it waits less than 0.2 s.
 */
export function writtenWaits(result: WrittenRotation) {
  const counted = result.counted
  if (!counted) return undefined
  const waits = Object.entries(counted.sim.stalls ?? {})
    .map(([label, frames]) => {
      // (`<member> <action>`, or `swap <member>`)
      const [first, ...rest] = label.split(' ')
      const swap = first === 'swap'
      return {
        label,
        characterKey: (swap ? rest[0] : first) as CharacterKey,
        action: swap ? undefined : rest.join(' '),
        seconds: frames / 60 / counted.rotations,
      }
    })
    .filter((w) => w.seconds >= 0.1)
    .sort((a, b) => b.seconds - a.seconds)
  const seconds = waits.reduce((n, w) => n + w.seconds, 0)
  return seconds >= 0.2 ? { seconds, waits } : undefined
}
/** A conditional's state as the member (or the team) has it set */
export function ownConditional(
  database: ArtCharDatabase,
  teamId: string,
  members: TeamOptMember[],
  owner: SimBuffOwner,
  path: string[]
) {
  const member = members.find((m) => m.characterKey === owner)
  const conditional = (
    owner === 'team'
      ? database.teams.get(teamId)?.conditional
      : member
        ? database.teamChars.get(member.teamCharId)?.conditional
        : undefined
  ) as Record<string, Record<string, string>> | undefined
  const set = conditional?.[path[0]]?.[path[1]]
  if (set !== undefined || owner === 'team') return set
  // (a gear effect nobody set: by rule, as Team optimize counts it)
  const rules = teamRuleConditionals(
    database,
    teamId,
    database.teams.get(teamId)?.teamOpt?.attacks ?? {}
  )[owner] as Record<string, Record<string, string>> | undefined
  return rules?.[path[0]]?.[path[1]]
}
/**
 * A conditional's state as the KQM tab has it: its own team switches and members' switches
 * (`TeamOptKqm.teamConditional`, `passives`), never the members' own. Not set up yet: the team's.
 */
export function kqmConditional(
  database: ArtCharDatabase,
  teamId: string,
  members: TeamOptMember[],
  owner: SimBuffOwner,
  path: string[]
) {
  const kqm = database.teams.get(teamId)?.teamOpt?.kqm
  if (!kqm?.teamConditional)
    return ownConditional(database, teamId, members, owner, path)
  if (owner === 'team')
    return (
      (kqm.teamConditional as Record<string, Record<string, string>>)[
        path[0]
      ]?.[path[1]] || undefined
    )
  return kqm.passives?.[owner]?.[path[0]]?.[path[1]] || undefined
}
export type WrittenRotation = NonNullable<ReturnType<typeof simulateWritten>>
