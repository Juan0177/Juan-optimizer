import type { TeamOptEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import type {
  KqmPlayed,
  KqmReplayInput,
  RunAttackState,
  TeamSetup,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  GenderKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import type {
  KqmMains,
  KqmPiece,
  KqmRolls,
  KqmSets,
  KqmStandard,
} from '@genshin-optimizer/gi/solver'
import type { KqmBuildSettings, KqmBuiltProblem } from './kqmBuild'

export interface KqmWeapon {
  key: WeaponKey
  refinement: number
}

export interface KqmBuild {
  weapon: KqmWeapon
  sets: KqmSets
  mains: KqmMains
  rolls: KqmRolls
  /** Its artifact standard (absent: KQMS) */
  standard?: KqmStandard
  /** A tier's five pieces (flower, plume, sands, goblet, circlet), as the search placed them */
  layout?: KqmPiece[]
}

/** Another build for one member (the others at their best), and the team's damage with it */
export interface KqmCatchUp {
  status: 'matched' | 'tied' | 'limit'
  /** Extra average rolls beyond the standard 20-roll budget; the original build is unchanged. */
  rolls: KqmRolls
  count: number
  total: number
  target: number
}

export interface KqmOption extends KqmBuild {
  total: number
  /** Its requirements are not met */
  unmet: boolean
  /**
   * Estimated extra rolls to match the ranking's best (feasible) option: how far behind it this
   * one is, in substat rolls (absent for the best, and for options that miss a requirement)
   */
  behind?: KqmCatchUp
  /**
   * The requirements it misses: whose (a teammate's ER can hang on this member's weapon), their
   * stat's path, what it reaches, what it needs
   */
  shortfalls?: {
    characterKey?: CharacterKey
    path: string[]
    value: number
    min: number
  }[]
  /**
   * Teammates' builds searched again for it: its weapon changes their Energy Recharge
   * requirement (Favonius particles, a weapon's energy), so their artifacts use the ER it frees or
   * make up what it no longer gives. Its `total` is the team's with them.
   */
  team?: Partial<Record<CharacterKey, KqmBuild>>
  /**
   * Ranked for comparison only: its weapon at another refinement ticked for its group
   * (`TeamOptKqm.compareRefinements`), never one the builds may take
   */
  compare?: true
  /**
   * A one-copy weapon (`KQM_ONE_COPY`) a teammate holds: the option takes it from them, and they
   * take their best other weapon (in `team`). Its `total` is the team's after the swap.
   */
  takenFrom?: CharacterKey
}

export interface KqmRanking {
  /** The best build with each set (or 2+2), the weapon the best one's */
  sets: KqmOption[]
  /** The best build with each weapon, the sets the best one's */
  weapons: KqmOption[]
}

export interface KqmResult {
  builds: Partial<Record<CharacterKey, KqmBuild>>
  /** Snapshot of the constellations actually used, including kept members. */
  constellations: Partial<Record<CharacterKey, number>>
  /** Total ER percentages: user target, minimum after weapon energy adjustments, and actual. */
  energyRecharge: Partial<
    Record<CharacterKey, { target: number; minimum: number; value: number }>
  >
  /** The team with the builds (kept members: their own) */
  after: TeamOptEvaluation
  rankings: Partial<Record<CharacterKey, KqmRanking>>
  /**
   * Per member: the weapon and set effects counted as on by rule (`itemConditionals`) because
   * the user never set them, for the member's weapon and sets
   */
  assumed: Partial<Record<CharacterKey, { path: string[]; value: string }[]>>
  optimized: CharacterKey[]
  /**
   * juanlab: the members of `KqmRunArgs.own`. Their `builds` entry only names weapon and sets: its
   * `rolls` are empty and an empty slot's main stat reads `atk_`, never their real artifacts
   */
  own?: CharacterKey[]
  rounds: number
  /** The artifact tiers' model its builds were made with (`KQM_TIER_MODEL`; absent: the first) */
  tiers?: number
  /**
   * The written rotation as it was played for these builds (`KqmRunArgs.replay`); absent: the
   * team's attacks were used as they are (nothing written)
   */
  played?: KqmPlayed
  /**
   * A quick search's (not `TeamOptKqm.fullSearch`) per member: the weapons and sets left out after the first
   * round, as far behind its best (not ranked)
   */
  screenedOut?: Partial<
    Record<CharacterKey, { weapons: KqmWeapon[]; sets: ArtifactSetKey[] }>
  >
}

/**
 * What a KQM run is doing, never going back to an earlier one: everyone's first build, the rounds
 * that improve them, every weapon and set ranked, then what the rankings found better, taken and
 * ranked again
 */
export type KqmStage = 'find' | 'improve' | 'rank' | 'check'

/** A KQM run's progress */
export interface KqmStep {
  stage: KqmStage
  /** The member being searched (none: something for the whole team) */
  characterKey?: CharacterKey
  /** While first builds are found: the members who have one */
  found?: CharacterKey[]
  /**
   * How much of it is done: a member's weapons tried with its current artifacts, then the searches
   * for the best few of them; or the options ranked
   */
  count?: {
    of: 'weapons' | 'artifacts' | 'options'
    done: number
    total: number
  }
  /** How far through the run it starts (0 to 1, estimated; it never goes back) */
  progress: number
  /** What it is taken to add to `progress` */
  covers: number
  /** Builds tried so far (main stats and rolls placed for a weapon and sets) */
  tried: number
  /** The team so far, once it meets its requirements: its damage in a rotation of this length */
  best?: { total: number; rotationTime?: number }
}

/** A team's equipment at a glance: one of `kqmTopTeams` */
export interface KqmTeamOption {
  /** The member whose weapon or sets differ from the run's (absent: the run's own builds) */
  changed?: CharacterKey
  /** Every optimized member's weapon and sets */
  builds: Partial<Record<CharacterKey, Pick<KqmBuild, 'weapon' | 'sets'>>>
  /** The team's damage per rotation */
  total: number
}

/** Builds a run's problems away from the calling thread (`kqmBuildWorkers`) */
export interface KqmProblemBuilder {
  build(
    setup: TeamSetup,
    settings: KqmBuildSettings
  ): Promise<KqmBuiltProblem | undefined>
}

export interface KqmBuilders {
  /** Starts them, before there is anything to build */
  prepare(): void
  builder(
    database: ArtCharDatabase,
    isCancelled: () => boolean
  ): KqmProblemBuilder
  release(afterMs: number): void
}

export interface KqmRunArgs {
  database: ArtCharDatabase
  /** Where problems are built; absent or `inline`: in this thread */
  builders?: KqmBuilders
  teamId: string
  gender: GenderKey
  teamOpt: TeamOpt
  onStep?: (step: KqmStep) => void | Promise<void>
  isCancelled?: () => boolean
  maxRounds?: number
  /**
   * The written rotation played for KQM builds (at the KQM constellations, with the builds' own
   * weapons and sets; never the members' own gear): before the search with no gear, then again
   * with the builds found, which are searched again while what it plays changes. Without it, or
   * when it gives nothing, the team's attacks are used as they are.
   */
  replay?: (
    input: KqmReplayInput
  ) => KqmPlayed | undefined | Promise<KqmPlayed | undefined>
  /**
   * States every attack of the played rotation gets in this run (not saved with the rotation): e.g.
   * Wolf's Gravestone's passive at its uptime against the team's enemy
   */
  attackStates?: readonly RunAttackState[]
  /**
   * The builds found so far, with their rankings, when a ranking finds a better build and the run
   * goes on to take it: shown while the run improves on them (its result replaces them)
   */
  onEarly?: (result: KqmResult) => void
  /**
   * Another run's builds to start from (the same team at another constellation): its members'
   * rounds only, from them (no warm-up, no rankings, no passes after them), a quick neighbour of
   * that run. Its result has no rankings.
   */
  from?: Partial<Record<CharacterKey, KqmBuild>>
  /**
   * With `from`: the members searched again (one, or several), their weapons and sets kept (main
   * stats and rolls refitted); the others keep their builds. Members at other constellations, for
   * about one ranking row's work each.
   */
  only?: CharacterKey | readonly CharacterKey[]
  /**
   * juanlab: with `from` and `only`, the members in `only` searched in full (any weapon and sets
   * the settings allow), not refitted; the others still keep their builds
   */
  searchOnly?: boolean
  /**
   * juanlab: members that keep the build of their loadout in `database` (level, talents,
   * constellation, weapon, artifacts, switches, bonus stats); never searched, ranked or refitted
   */
  own?: readonly CharacterKey[]
  /** Skip the full per-member weapon/set ranking sweep (`rankings` left empty): faster for scenario comparisons. */
  skipRankings?: boolean
  /** Keep the KQM worker pool warm after the run finishes (e.g. when running several scenarios back-to-back). */
  keepWorkers?: boolean
  /** Build problems & search inline in the current thread/worker (avoids spawning nested workers). */
  inline?: boolean
  /** With `from` + `only`: return the final refitted score & builds directly without rebuilding `finish()`. */
  summaryOnly?: boolean
  /** Override how many screened main-stat combinations are refined per set (default `MAINS_SEARCHED`). */
  mainsSearched?: number
  /** Pre-played rotation to reuse directly without calling `replay`. */
  initialPlayed?: KqmPlayed
  /**
   * With `from` + `only`: baseline ER requirements (%) per member. Any non-raised teammate whose
   * ER requirement shifts after the upgrade/replay is also refitted (fixed weapon & sets) so
   * team-wide ER taxes (e.g. dropping Favonius for R1) and ER savings (e.g. battery constellations
   * or extra Skill casts) are priced accurately into team DPS.
   */
  baseEr?: Partial<Record<CharacterKey, number>>
  /** Optional screened-out weapons/sets from a base KQM run for unchanged teammates (only used when !fullSearch). */
  seedScreenedOut?: KqmResult['screenedOut']
  /**
   * Per-member search space override when starting from `from` (used by fast scenario comparisons):
   * - `'keep'`: keep the member's `from` build untouched (0 problems compiled)
   * - `{ weapons, four, two, ... }`: restrict that member's search to these candidate weapons & sets
   */
  spaceLimits?: Partial<
    Record<
      CharacterKey,
      | 'keep'
      | {
          weapons?: KqmWeapon[]
          four?: ArtifactSetKey[]
          two?: ArtifactSetKey[]
          /** Also retain every allowed Favonius, calculator-energy, and team-buff weapon */
          keepTeamEnergyWeapons?: boolean
          /** Also retain every allowed ER-substat weapon (plus the sets of 2-piece ER, Emblem's) */
          keepErWeapons?: boolean
          /** Also retain every allowed team-buffing artifact set */
          keepTeamSets?: boolean
        }
    >
  >
}
