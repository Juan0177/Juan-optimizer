import type {
  PlannedPlay,
  TeamProgram,
  TeamProgramProblem,
  TeamSetup,
} from '@genshin-optimizer/engine/team'
import {
  createTeamPrograms,
  isErFilter,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, TeamOpt } from '@genshin-optimizer/gi/db'
import type { KqmProblemSpec } from '@genshin-optimizer/gi/solver'
import {
  kqmFormulaIR,
  tapeFormulaIR,
  withStatOutput,
} from '@genshin-optimizer/gi/solver'
import {
  collectTerms,
  mergeIdentical,
  prod,
  statFilterMinimum,
} from '@genshin-optimizer/gi/wr'
import { kqmBuffKeep, kqmProblemAttacks } from './kqmTeam'

/** What a KQM problem is built from: a member's artifacts variable, the rest of the team fixed */
export interface KqmBuildSettings
  extends Pick<TeamProgramProblem, 'arts' | 'dyn' | 'statFilters' | 'weapons'> {
  /** The rotation as it is played, with the buffs of gear that nobody in the problem has too */
  attacks: TeamOpt['attacks']
  /** The sets `dyn` may have (absent: any) */
  sets?: ReadonlySet<string>
  /**
   * The damage's factor: a play of another length than the run's counts its damage over the run's
   * length (damage per second alike); absent: 1
   */
  objectiveScale?: number
}

/** A built KQM problem (`KqmProblemSpec` without its id), with its requirements' stat paths */
export interface KqmBuiltProblem extends Omit<KqmProblemSpec, 'id'> {
  paths: string[][]
  /** Each requirement's member (a teammate's too: their ER can hang on this member's weapon) */
  members: CharacterKey[]
}

type Requirements = NonNullable<TeamProgramProblem['statFilters']>

/** What a problem's formulas hang on of its requirements: not how much Energy Recharge they ask */
export const formulasRequired = (requirements: Requirements) =>
  JSON.stringify(
    Object.entries(requirements).map(([ck, filters]) => [
      ck,
      Object.entries(filters ?? {}).map(([path, settings]) => [
        path,
        isErFilter(path) ? settings.map((s) => !!s.disabled) : settings,
      ]),
    ])
  )

/** `built` with the Energy Recharge that `requirements` ask for (alike: `formulasRequired`) */
export function withErRequired(
  built: KqmBuiltProblem,
  requirements: Requirements
): KqmBuiltProblem {
  const asked = new Map(
    Object.entries(requirements).map(([ck, filters]) => [
      ck,
      Object.entries(filters ?? {}).flatMap(([path, settings]) =>
        isErFilter(path)
          ? settings
              .filter((s) => !s.disabled)
              .map((s) => statFilterMinimum(s.value, '%'))
          : []
      ),
    ])
  )
  return {
    ...built,
    mins: built.mins.map((min, i) =>
      built.paths[i].at(-1) === 'enerRech_'
        ? (asked.get(built.members[i])?.shift() ?? min)
        : min
    ),
  }
}

/** `built` with one more requirement: at least `min` of a stat from the member's own artifacts */
export function withArtifactStat(
  built: KqmBuiltProblem,
  member: CharacterKey,
  key: string,
  min: number
): KqmBuiltProblem | undefined {
  if (!built.graph) return undefined
  const graph = withStatOutput(built.graph, key)
  return {
    ...built,
    graph,
    scales: graph.columns,
    mins: [...built.mins, min],
    paths: [...built.paths, ['art', key]],
    members: [...built.members, member],
  }
}

/** The rotation's damage, then the member's requirements, for this problem alone */
export function buildKqmProblem(
  database: ArtCharDatabase,
  { teamId, gender, settings }: Omit<TeamSetup, 'weapons'>,
  { attacks, sets, objectiveScale, ...problem }: KqmBuildSettings
): KqmBuiltProblem | undefined {
  const nodes = teamRotationNodes(database, teamId, gender, {
    ...settings,
    ...problem,
    attacks: kqmProblemAttacks(attacks, kqmBuffKeep({ ...problem, sets })),
  })
  if (!nodes) return undefined
  // each buff group is optimized apart: shared parts (the member's stats, the teammates' buffs)
  // would be computed once per group without the merge
  const formulas = mergeIdentical([
    ...nodes.terms.map((t) =>
      objectiveScale === undefined ? t.node : prod(objectiveScale, t.node)
    ),
    ...nodes.constraints.map((c) => c.value),
  ])
  const graph = kqmFormulaIR(formulas)
  return {
    graph,
    nTerms: nodes.terms.length,
    mins: nodes.constraints.map((c) => c.min),
    scales: graph.columns,
    paths: nodes.constraints.map((c) => c.path),
    members: nodes.constraints.map((c) => c.characterKey),
  }
}

/** What a search changes the most: the damage is merged into as few terms as hang on it */
const SUBSTATS = new Set<string>(allSubstatKeys)
const isSubstat = (column: string) => SUBSTATS.has(column)

/**
 * Builds problems as `buildKqmProblem` does, from one calculation of the whole team per setup
 * (`createTeamProgram`): a problem is it with the others' gear filled in.
 */
export function createKqmBuilder(database: ArtCharDatabase) {
  const programOf = createTeamPrograms(database)
  const plans = new WeakMap<
    TeamProgram,
    WeakMap<TeamOpt['attacks'], PlannedPlay>
  >()
  /** Setups with a form that a program does not know: each problem is built by itself */
  const failed = new WeakSet<TeamSetup>()

  function planOf(program: TeamProgram, attacks: TeamOpt['attacks']) {
    let byAttacks = plans.get(program)
    if (!byAttacks) plans.set(program, (byAttacks = new WeakMap()))
    let play = byAttacks.get(attacks)
    if (!play) byAttacks.set(attacks, (play = program.plan(attacks)))
    return play
  }

  return (
    setup: TeamSetup,
    settings: KqmBuildSettings
  ): KqmBuiltProblem | undefined => {
    if (failed.has(setup)) return buildKqmProblem(database, setup, settings)
    try {
      const { attacks, sets, objectiveScale = 1, ...problem } = settings
      const program = programOf(setup, attacks, problem.weapons)
      if (!program) return undefined
      const { tape, terms, constraints } = program.problem({
        ...problem,
        play: planOf(program, attacks),
        keep: kqmBuffKeep({ ...problem, sets }),
      })
      const damage = collectTerms(
        tape,
        terms.map(({ step, hits }) => ({ step, hits: hits * objectiveScale })),
        isSubstat
      )
      const graph = tapeFormulaIR(tape, [
        ...damage,
        ...constraints.map(({ step }) => step),
      ])
      return {
        graph,
        nTerms: damage.length,
        mins: constraints.map((c) => c.min),
        scales: graph.columns,
        paths: constraints.map((c) => c.path),
        members: constraints.map((c) => c.characterKey),
      }
    } catch {
      failed.add(setup)
      return buildKqmProblem(database, setup, settings)
    }
  }
}

export type KqmBuilder = ReturnType<typeof createKqmBuilder>
