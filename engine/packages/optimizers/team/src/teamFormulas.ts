import type { TeamRotationNodes } from '@genshin-optimizer/engine/team'
import { constValue } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedArtifact,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import type { KqmFormulaIR } from '@genshin-optimizer/gi/solver'
import { kqmFormulaIR } from '@genshin-optimizer/gi/solver'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import {
  assignReads,
  constant,
  mapFormulas,
  mergeTerms,
  optimize,
  optimizeFolded,
  precompute,
  prod,
  sum,
} from '@genshin-optimizer/gi/wr'
import { evaluateTeamNodes, teamOptArtValues } from './evaluate'
import type { TeamOptEvaluation, TeamOptSolveInput } from './solveTypes'

/** The team's damage as a function of one member's artifacts, with the requirements it can move */
export interface MemberProblem extends Pick<TeamOptSolveInput, 'objective'> {
  constraints: {
    characterKey: CharacterKey
    value: OptNode
    min: number
    path: string[]
  }[]
  /** The other members whose (fixed) builds do not meet theirs */
  unmetOthers: Set<CharacterKey>
}

export type TeamArtifacts = Partial<
  Record<CharacterKey, readonly ICachedArtifact[]>
>

/** The team's formulas in one play with one set of weapons, for any builds of its members */
export interface TeamFormulas {
  /** The rotation's damage with these builds, not scaled */
  evaluate: (arts: TeamArtifacts) => TeamOptEvaluation
  /** `characterKey`'s problem around the others' builds */
  problem: (arts: TeamArtifacts, characterKey: CharacterKey) => MemberProblem
  /** `characterKey`'s own requirements around the others' builds (absent: for the caller to make) */
  minimums?: (
    arts: TeamArtifacts,
    characterKey: CharacterKey
  ) => { value: OptNode; min: number; path: string[] }[]
  /** The damage, then each requirement, as formulas of every member's pieces (`member|stat`) */
  whole: () => WholeFormula
}

export interface WholeFormula {
  /**
   * (the same one for every set of weapons the rotation is played the same with, where the weapons
   * are variables too: `held`)
   */
  graph: KqmFormulaIR
  requirements: { characterKey: CharacterKey; path: string[]; min: number }[]
  /** The variables of the weapons held: 1 each, those of the others 0 */
  held: ReadonlySet<string>
  /** What the damage counts times */
  scale: number
}

/** The stats that builds add up to, by `member|stat` */
export function teamStats(
  arts: TeamArtifacts,
  mainStatAssumptionLevel: number
): Record<string, number> {
  const stats: Record<string, number> = {}
  for (const [member, pieces] of Object.entries(arts))
    for (const piece of pieces ?? [])
      for (const [stat, value] of Object.entries(
        teamOptArtValues(piece, mainStatAssumptionLevel)
      )) {
        const key = `${member}|${stat}`
        stats[key] = (stats[key] ?? 0) + value
      }
  return stats
}

const keepVariables = ({ path: [p] }: { path: readonly string[] }) =>
  p !== 'dyn'

/** The rotation's damage, over a play `scale` times as short */
export function damageNode(
  { terms }: Pick<TeamRotationNodes, 'terms'>,
  scale: number
): OptNode {
  const damage = terms.length ? sum(...terms.map((t) => t.node)) : constant(0)
  return optimize(
    [scale === 1 ? damage : prod(scale, damage)],
    {},
    keepVariables
  )[0]
}

export function memberProblem(
  characterKey: CharacterKey,
  objective: OptNode,
  constraints: readonly MemberProblem['constraints'][number][]
): MemberProblem {
  return {
    objective,
    // constraints its build can't move: nothing to optimize (a teammate's keeps its owner)
    constraints: constraints
      .filter(({ value }) => value.operation !== 'const')
      .map(({ characterKey, value, min, path }) => ({
        characterKey,
        value,
        min,
        path,
      })),
    unmetOthers: new Set(
      constraints
        .filter(
          (c) =>
            c.characterKey !== characterKey &&
            c.value.operation === 'const' &&
            !(constValue(c.value) >= c.min)
        )
        .map((c) => c.characterKey)
    ),
  }
}

/**
 * The team's formulas in one play with one set of weapons, `members`' artifacts all variables
 * (`nodes`: `teamRotationNodes` with `dyn: members`): any builds' damage and any member's problem
 * follow from the builds' stats, without calculating the team again.
 */
export function createTeamFormulas({
  database,
  teamId,
  attacks,
  nodes,
  scale,
  mainStatAssumptionLevel,
}: {
  database: ArtCharDatabase
  teamId: string
  attacks: TeamOpt['attacks']
  nodes: TeamRotationNodes
  scale: number
  mainStatAssumptionLevel: number
}): TeamFormulas {
  const requirements = nodes.constraints.map((c) => c.value)
  const outputs = [...nodes.terms.map((t) => t.node), ...requirements]
  let compute: ReturnType<typeof precompute<1>> | undefined
  let whole: OptNode[] | undefined
  let graph: KqmFormulaIR | undefined
  /** By member: the formulas with its variables as the solver reads them, and where the others' are */
  const own = new Map<
    CharacterKey,
    { formulas: OptNode[]; holds: WeakMap<OptNode, boolean> }
  >()
  const wholeOf = () =>
    (whole ??= mergeTerms([damageNode(nodes, scale), ...requirements]))
  const ownOf = (characterKey: CharacterKey) => {
    let found = own.get(characterKey)
    if (!found) {
      const prefix = `${characterKey}|`
      found = {
        formulas: mapFormulas(
          wholeOf(),
          (n) => n,
          (n) =>
            n.operation === 'read' && n.path[1].startsWith(prefix)
              ? { ...n, path: ['dyn', n.path[1].slice(prefix.length)] }
              : n
        ),
        holds: new WeakMap(),
      }
      own.set(characterKey, found)
    }
    return found
  }
  const statsOf = (arts: TeamArtifacts) =>
    teamStats(arts, mainStatAssumptionLevel)
  return {
    evaluate(arts) {
      compute ??= precompute(outputs, {}, (read) => read.path[1], 1)
      const values = compute([{ values: statsOf(arts) }])
      const byNode = new Map(outputs.map((node, i) => [node, values[i]]))
      return evaluateTeamNodes(
        database,
        teamId,
        attacks,
        nodes,
        (node) => byNode.get(node)!
      )
    },
    problem(arts, characterKey) {
      const { formulas, holds } = ownOf(characterKey)
      const stats = statsOf({ ...arts, [characterKey]: [] })
      const [damage, ...values] = optimizeFolded(
        assignReads(
          formulas,
          ({ path: [, key] }) =>
            key.includes('|') ? (stats[key] ?? 0) : undefined,
          holds
        )
      )
      return memberProblem(
        characterKey,
        damage,
        nodes.constraints.map((c, i) => ({ ...c, value: values[i] }))
      )
    },
    whole: () => ({
      graph: (graph ??= kqmFormulaIR(wholeOf())),
      requirements: nodes.constraints,
      held: new Set(),
      scale: 1,
    }),
  }
}

/** Plays whose formulas are kept (1 to 3 MB each): a weapon search goes back and forth between 20 to 30 */
const PLAYS_KEPT = 24

/**
 * The team's formulas by play. Building them takes less than two direct calculations and answers
 * every later question about the play, and most plays are asked for again.
 */
export function createFormulaCache() {
  const kept = new Map<string, TeamFormulas | undefined>()
  return (
    play: string,
    build: () => TeamFormulas | undefined
  ): TeamFormulas | undefined => {
    const found = kept.has(play) ? kept.get(play) : build()
    kept.delete(play)
    kept.set(play, found)
    if (kept.size > PLAYS_KEPT) kept.delete(kept.keys().next().value!)
    return found
  }
}
