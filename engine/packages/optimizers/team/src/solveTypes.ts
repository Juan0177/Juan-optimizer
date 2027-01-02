import type {
  BonusStats,
  PlayedPace,
  RunAttackState,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
  MainStatKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ArtSetExclusion,
  ICachedArtifact,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import type { TeamOptPoolCauses } from './poolCauses'
import type { TeamOptRunRotation } from './runRotation'

/** What the optimizer of one member is given: the rest of the team is fixed */
export interface TeamOptSolveInput {
  /** Alternative builds are searched while the user can interact with the result. */
  background?: boolean
  /** The best build a careful search finds will do, without the proof that it is the best */
  unproven?: boolean
  characterKey: CharacterKey
  arts: ICachedArtifact[]
  /** The team's rotation damage, as a function of the member's artifacts */
  objective: OptNode
  constraints: { value: OptNode; min: number }[]
  exclusion: ArtSetExclusion
  mainStatAssumptionLevel: number
  /** How many builds to find, best first (default 1): the next ones come in `more` */
  topN?: number
  /** Told, after the search, how much of the space it went through */
  onWork?: (work: { tested: number; total: number }) => void
}

/** How a build is searched */
export type TeamOptSearchEffort = Pick<
  TeamOptSolveInput,
  'background' | 'unproven'
>
/** For a ranking's hundreds of builds */
export const UNPROVEN: TeamOptSearchEffort = {
  background: true,
  unproven: true,
}

/** Reusable GPU set ranker for one `(member, weapon)`: evaluates 4pc sets and 2pc+2pc pairs on one compiled pipeline. */
export interface TeamOptSetRanker {
  solveSet: (
    arts: readonly ICachedArtifact[],
    required: readonly string[],
    minCount: 2 | 4
  ) => Promise<
    { value: number; artifactIds: string[] } | undefined | 'fallback'
  >
  solveMixed: (
    arts: readonly ICachedArtifact[],
    forbidPairs: readonly (readonly [string, string])[]
  ) => Promise<
    { value: number; artifactIds: string[] } | undefined | 'fallback'
  >
  destroy: () => void
}

/** The best build for `input` (with `topN`, the next ones in `more`), if any meets its constraints */
export type TeamOptSolver = ((input: TeamOptSolveInput) => Promise<
  | {
      value: number
      artifactIds: string[]
      more?: { value: number; artifactIds: string[] }[]
    }
  | undefined
>) & {
  createSetRanker?: (input: {
    arts: ICachedArtifact[]
    objective: OptNode
    constraints: { value: OptNode; min: number }[]
    exclusion: ArtSetExclusion
    mainStatAssumptionLevel: number
    background?: boolean
  }) => Promise<TeamOptSetRanker | undefined>
}

/**
 * What a run is doing, in order (it never goes back to an earlier one): each member's first build,
 * the same again around the others' new ones, gear moved between members, and the last search of
 * the builds it settled on
 */
export type TeamOptStage = 'find' | 'improve' | 'swap' | 'check'

/** A step of a run: whose turn it is, and in what */
export interface TeamOptTurn {
  round: number
  maxRounds: number
  /** Position of `characterKey` among the members being optimized */
  step: number
  steps: number
  characterKey: CharacterKey
  /** The weapon being tried, when weapons are optimized too (1-based, of `weapons`) */
  weapon?: number
  weapons?: number
  /**
   * While weighing an energy weapon: the member re-optimized with the Energy Recharge
   * requirement the weapon gives it
   */
  energyFor?: CharacterKey
  /**
   * Choosing everyone's gear together (`createTeamAuction`), before each build is checked: how far
   * that is (0 to 1), and what the rest of the step is taken to add
   */
  together?: { progress: number; covers: number }
  /** Trying exchanges with the other members (see `optimizeTeam`) */
  exchange?: boolean
  /** Taking the pieces its set rules or minimums need from the other members */
  repair?: boolean
  /** Checking the member's free pieces one slot at a time, once the rounds are done */
  finalCheck?: boolean
  /** Finding the next best team builds (`TeamOpt.topN`), once the best one is found */
  alternatives?: boolean
}

/** A step, with how far the run is */
export interface TeamOptStep extends TeamOptTurn {
  stage: TeamOptStage
  /** How far through the run's steps it starts (0 to 1, estimated; it never goes back) */
  progress: number
  /** What the step is taken to add to `progress` */
  covers: number
  /** The members who already had their turn in this stage */
  done: CharacterKey[]
  /**
   * The best team so far that meets every requirement: its damage in a rotation of this length, and
   * what its damage per second gains over the equipped team's (0.1: a tenth)
   */
  best?: { total: number; rotationTime?: number; gain: number }
}

export type TeamOptBuilds = Partial<
  Record<CharacterKey, Record<ArtifactSlotKey, string | undefined>>
>

/** Shared reactions' damage by contributor: of each member that triggers them, by attack */
export type SharedDamage = Partial<
  Record<CharacterKey, Record<number, Partial<Record<CharacterKey, number>>>>
>

export interface TeamOptEvaluation {
  /** The rotation's damage */
  total: number
  /**
   * Per member, the damage of its own attacks; a shared reaction's (Lunar-Crystallize, Lunar-Charged,
   * Stellar Swirl) counts for each contributor as much as its stats add (`shared`), whoever triggers it
   */
  members: Partial<Record<CharacterKey, number>>
  /** Per member, each attack's damage per rotation */
  attacks: Partial<Record<CharacterKey, number[]>>
  /** Of these, a shared reaction's damage by contributor: per member that triggers it, by attack */
  shared?: SharedDamage
  /** Per member, the indices of its constraints that are not met */
  unmet: Partial<Record<CharacterKey, number[]>>
  /** Per member, its requirements that are not met: what they need, and what the build reaches */
  shortfalls?: Partial<Record<CharacterKey, TeamOptShortfall[]>>
}

/** A requirement a build does not meet (in the stat's own unit: a fraction for percentages) */
export interface TeamOptShortfall {
  /** Its stat's path in the member's data (as in its Optimize tab's requirements) */
  path: string[]
  /** What the build reaches */
  value: number
  /** What it needs */
  min: number
}

/** Another team build: the best one with one member's artifacts changed */
export interface TeamOptAlternative {
  builds: TeamOptBuilds
  after: TeamOptEvaluation
  /** The member whose artifacts differ from the best build's */
  changed: CharacterKey
}

export interface TeamOptResult {
  builds: TeamOptBuilds
  /** Each member's weapon (its current one unless weapons are optimized) */
  weapons: Partial<Record<CharacterKey, string>>
  before: TeamOptEvaluation
  after: TeamOptEvaluation
  /** Rounds run (each round optimizes every member once) */
  rounds: number
  /** The final pass stopped at its move limit with a further gain available. */
  finalCheckLimited?: boolean
  /** The members that were optimized, in order */
  optimized: CharacterKey[]
  /**
   * Per member with an Energy Recharge requirement: how much the team's energy weapons lower it
   * (percent points), and which weapons
   */
  energy?: Partial<
    Record<CharacterKey, { relief: number; weaponIds: string[] }>
  >
  /**
   * Optimized members left with a weapon that is not ticked in the weapon chooser: none of the
   * ticked ones was free for them, so they kept theirs
   */
  untickedWeapons?: CharacterKey[]
  /**
   * Optimized members whose own build (before the run) breaks their set rules: they could not keep
   * it, which can leave the team below where it started
   */
  startBreaksSetRules?: CharacterKey[]
  /**
   * Optimized members whose own weapon (before the run) is not ticked in the weapon chooser while
   * a ticked one was free for them: they could not keep it, which can leave the team below where it
   * started
   */
  startUntickedWeapons?: CharacterKey[]
  /**
   * The next best team builds (`TeamOpt.topN` − 1 at most), best first: each one is this build
   * with one member's artifacts changed (its next best ones, the others as they are), the
   * weapons the same
   */
  alternatives?: TeamOptAlternative[]
  /** The states every attack got in the run (`optimizeTeam`'s `attackStates`): its damage has them */
  attackStates?: RunAttackState[]
  /**
   * The attacks the run played, when it played the written rotation itself (`teamOptRunGear`: the
   * sets and weapons it tried timed in it); its damage is per these. Absent: the team's own.
   */
  attacks?: TeamOpt['attacks']
  /** The written rotation's average length with the result's weapons. */
  rotationTime?: number
  /** Its first rotation and the ones after it, when it is counted from the fight's start */
  pace?: PlayedPace
  /** Seconds each member is on the field a rotation, as the rotation plays with the result's weapons */
  fieldTime?: Partial<Record<CharacterKey, number>>
  /** The reference rotation time when evaluating the equipped gear separately. */
  beforeRotationTime?: number
  /** Energy calculator inputs replayed for the displayed gear. */
  refreshedEnergyCalculator?: TeamOptEnergyCalculator
  /** Saved with weapon-dependent rotations so the equipment inspector can replay them. */
  writtenRotation?: TeamOptRunRotation
  /** Each optimized member's other builds: with each weapon it may take, in each set it may wear */
  options?: Partial<Record<CharacterKey, TeamOptMemberOptions>>
  /** Members whose weapon rankings finished, including those with no alternatives. */
  rankedMembers?: CharacterKey[]
  /** All member rankings and coordinated gear comparisons finished. */
  rankingsComplete?: boolean
  rankingBonusStats?: Partial<Record<CharacterKey, BonusStats>>
  gearComparisons?: TeamOptGearComparison[]
}

export type TeamOptSetPair = readonly [ArtifactSetKey, ArtifactSetKey]

export interface TeamOptSetChoice {
  /** Four or more pieces of one set. */
  set?: string
  /** Two distinct 2-piece bonuses. */
  setPair?: TeamOptSetPair
}

export const teamOptSetKey = ({ set, setPair }: TeamOptSetChoice) =>
  setPair?.join('+') ?? set ?? ''

/** A coordinated alternative scored with one feasible, shared inventory. */
export interface TeamOptGearComparison extends TeamOptPickView {
  changed: CharacterKey[]
}

/** A member's best build with another weapon or in another set, the rest of the team as found */
export interface TeamOptOption extends TeamOptSetChoice {
  weaponId: string
  /** None: no build with this weapon meets the member's requirements */
  artifactIds?: Record<ArtifactSlotKey, string | undefined>
  /** The team's damage as the run ranks builds (`TeamOptMemberOptions.best`: the result's) */
  value: number
  /** It leaves another member's requirement unmet */
  unmet?: true
}

export interface TeamOptMemberOptions {
  /** The result's own value, as the options are ranked */
  best: number
  /** Best first */
  weapons: TeamOptOption[]
  /** Best first */
  sets: TeamOptOption[]
  /**
   * The best builds in the sets and with the weapon the member has, best first: its own among
   * them, unless others are all better (absent: not searched, a result of an older version)
   */
  sameSets?: TeamOptOption[]
}

/** A member's equipment picked by hand: a weapon and an optional set combination. */
export interface TeamOptPick extends TeamOptSetChoice {
  weaponId: string
  /** These very pieces (one of `sameSets`), not the best build of the choice */
  artifactIds?: TeamOptOption['artifactIds']
}

export type TeamOptPicks = Partial<Record<CharacterKey, TeamOptPick>>

/** The team with picks: its builds, weapons and damage as shown */
export interface TeamOptPickView {
  builds: TeamOptBuilds
  weapons: Partial<Record<CharacterKey, string>>
  after: TeamOptEvaluation
  attacks?: TeamOpt['attacks']
  rotationTime?: number
  pace?: PlayedPace
  fieldTime?: TeamOptResult['fieldTime']
  /**
   * The members whose Energy Recharge requirement the picks change (an energy weapon picked or
   * taken away): the run's, and now; their artifacts were searched again for it
   */
  teammatesEr?: { characterKey: CharacterKey; from: number; to: number }[]
}

/** A run's team to try other equipment on (`optimizeTeam`'s `onSession`) */
export interface TeamOptSession {
  /** The run's team value, as options are ranked */
  best: number
  /**
   * The team with `picks` (each made in turn on the one before: every member not picked as the
   * run found it, its artifacts searched again for a pick); its figures given to `onFigures` as
   * soon as known, then `characterKey`'s rankings under its pick
   */
  pick(
    picks: TeamOptPicks,
    characterKey: CharacterKey,
    options?: {
      onFigures?: (view: TeamOptPickView) => void
      isCancelled?: () => boolean
    }
  ): Promise<(TeamOptPickView & { rankings: TeamOptMemberOptions }) | undefined>
  /** A member's rankings in `s` under `pick`: each weapon (with the pick's set), each set (with its weapon) */
  rankings(
    s: {
      builds: TeamOptBuilds
      weaponIds: Partial<Record<CharacterKey, string>>
    },
    characterKey: CharacterKey,
    pick: TeamOptPick,
    isCancelled?: () => boolean,
    scope?: 'sets' | 'weapons'
  ): Promise<TeamOptMemberOptions | undefined>
}

export class TeamOptCancelled extends Error {
  constructor() {
    super('Team optimization cancelled')
  }
}

/**
 * No team build meets every optimized member's minimums (their Optimize tab's requirements, the ER
 * calculator's): per member, each one it misses, with the most a build of the artifacts and weapons
 * it may use can reach (`value`); `kept`, the kept members' builds below their own; `pool`, the
 * artifacts it may not use
 */
export class TeamOptRequirementsUnmet extends Error {
  constructor(
    readonly shortfalls: Partial<Record<CharacterKey, TeamOptShortfall[]>>,
    readonly kept: Partial<Record<CharacterKey, TeamOptShortfall[]>> = {},
    readonly pool?: TeamOptPoolCauses
  ) {
    super(
      `No build of the artifacts they may use meets the minimums of ${Object.keys(shortfalls).join(', ')}`
    )
  }
}

/**
 * No team build keeps every optimized member's set rules (their Optimize tab's set exclusions):
 * `characterKeys` are the members left outside them, even with the pieces the others hold; `kept`,
 * the kept members' builds below their minimums
 */
export class TeamOptSetRulesUnmet extends Error {
  constructor(
    readonly characterKeys: CharacterKey[],
    readonly kept: Partial<Record<CharacterKey, TeamOptShortfall[]>> = {},
    readonly pool?: TeamOptPoolCauses
  ) {
    super(
      `No build of the artifacts they may use keeps to the allowed sets of ${characterKeys.join(', ')}`
    )
  }
}

/** A slot no artifact an optimized member may use fills: what a piece of it must be */
export interface TeamOptEmptySlot {
  slotKey: ArtifactSlotKey
  /** The main stats its Optimize tab allows in the slot (absent: any) */
  mainStatKeys?: MainStatKey[]
  /** The artifact levels the run takes */
  levelLow: number
  levelHigh: number
  /** Pieces qualify, but every one is in another member's build */
  held?: true
}

/**
 * Optimized members with a slot no artifact they may use fills, though the inventory has pieces of
 * it: no result (its build would leave the slot empty)
 */
export class TeamOptSlotsUnfilled extends Error {
  constructor(
    readonly slots: Partial<Record<CharacterKey, TeamOptEmptySlot[]>>,
    readonly pool?: TeamOptPoolCauses
  ) {
    super(
      `No artifact they may use fills ${Object.entries(slots)
        .map(
          ([ck, empty]) => `${ck}'s ${empty?.map((s) => s.slotKey).join(', ')}`
        )
        .join('; ')}`
    )
  }
}

/** The settings ask for what no run can do: `message` says which, and what to change */
export class TeamOptSettingsError extends Error {}
