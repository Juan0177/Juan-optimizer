import type {
  TeamOptMember,
  TeamProgram,
  TeamProgramFormula,
  TeamSetup,
} from '@genshin-optimizer/engine/team'
import {
  createTeamPrograms,
  teamRuleConditionals,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedWeapon,
  StatFilters,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import type { KqmFormulaIR } from '@genshin-optimizer/gi/solver'
import { tapeFormulaIR } from '@genshin-optimizer/gi/solver'
import {
  collectTerms,
  FormulaTape,
  TapeFiller,
  tapeValues,
} from '@genshin-optimizer/gi/wr'
import { keepGraph } from './searchFormulas'
import type { TeamOptEvaluation } from './solveTypes'
import type { TeamArtifacts, TeamFormulas } from './teamFormulas'
import { memberProblem, teamStats } from './teamFormulas'

/** A rotation as it is played with some weapons */
export interface PlayWith {
  /** (the same object for the same play: its formula is made once) */
  attacks: TeamOpt['attacks']
  weapons: Partial<Record<CharacterKey, ICachedWeapon>>
  statFilters: Partial<Record<CharacterKey, StatFilters>>
  /** What its damage counts, over the run's own play's length */
  scale: number
}

/** What a play's formula hangs on of the requirements: which stats, not how much of them */
const statsAskedFor = (statFilters: PlayWith['statFilters']) =>
  JSON.stringify(
    Object.entries(statFilters).map(([ck, filters]) => [
      ck,
      Object.entries(filters ?? {}).map(([path, settings]) => [
        path,
        settings.map((s) => !s.disabled && s.value > Number.NEGATIVE_INFINITY),
      ]),
    ])
  )

/**
 * `createTeamFormulas` from one calculation of the team for a whole run (`createTeamProgram`): each
 * play is one formula of everyone's artifacts and weapons, so a set of weapons is only their
 * switches filled in. `undefined`: a form the program does not know (the caller calculates the
 * team for each set of weapons then).
 */
export function createPlayFormulas({
  database,
  teamId,
  gender,
  members,
  settings,
  weapons: mayHold,
  mainStatAssumptionLevel,
}: Omit<TeamSetup, 'settings'> & {
  database: ArtCharDatabase
  gender: GenderKey
  members: readonly TeamOptMember[]
  settings: Omit<TeamSetup['settings'], 'extraConditionals'>
  mainStatAssumptionLevel: number
}) {
  const programOf = createTeamPrograms(database)
  /** By the gear effects its rules decide */
  const setups = new Map<string, TeamSetup>()
  const setupFor = new WeakMap<TeamOpt['attacks'], TeamSetup>()
  const formulas = new WeakMap<
    TeamProgram,
    WeakMap<TeamOpt['attacks'], Map<string, TeamProgramFormula>>
  >()
  const graphs = new WeakMap<TeamProgramFormula, KqmFormulaIR>()
  let failed = false

  function setupOf(attacks: TeamOpt['attacks']) {
    let setup = setupFor.get(attacks)
    if (!setup) {
      const rules = teamRuleConditionals(database, teamId, attacks)
      const key = JSON.stringify(rules)
      setup = setups.get(key) ?? {
        teamId,
        gender,
        settings: { ...settings, extraConditionals: rules },
        weapons: mayHold,
      }
      setups.set(key, setup)
      setupFor.set(attacks, setup)
    }
    return setup
  }
  function formulaOf(program: TeamProgram, play: PlayWith) {
    const { attacks, statFilters } = play
    let byPlay = formulas.get(program)
    if (!byPlay) formulas.set(program, (byPlay = new WeakMap()))
    let byStats = byPlay.get(attacks)
    if (!byStats) byPlay.set(attacks, (byStats = new Map()))
    const key = statsAskedFor(statFilters)
    let formula = byStats.get(key)
    if (!formula) {
      formula = program.everyone({ play: program.plan(attacks), statFilters })
      byStats.set(key, formula)
    }
    return formula
  }

  /** A play's formula as a graph, everyone's pieces and weapons its variables */
  function graphOf(formula: TeamProgramFormula) {
    let graph = graphs.get(formula)
    if (!graph) {
      const { tape, terms, constraints } = formula
      const to = new FormulaTape()
      const filler = new TapeFiller(tape, to)
      filler.fill(() => undefined)
      const damage = terms.map(({ step, hits }) => ({
        step: filler.copy(step),
        hits,
      }))
      graph = tapeFormulaIR(to, [
        to.add(...collectTerms(to, damage, () => true)),
        ...constraints.map((c) => filler.copy(c.step)),
      ])
      graphs.set(formula, graph)
    }
    return graph
  }

  function formulasWith(play: PlayWith): TeamFormulas | undefined {
    const { attacks, scale, statFilters, weapons } = play
    if (members.some((m) => !m.isTc && !weapons[m.characterKey])) return
    const program = programOf(setupOf(attacks), attacks, weapons)
    if (!program) return
    const formula = formulaOf(program, play)
    const { tape, terms, constraints, attacks: parts } = formula
    const held = new Set(
      members.flatMap((m) =>
        m.isTc ? [] : program.held(m.characterKey, weapons[m.characterKey])
      )
    )
    const required = program
      .requirements(statFilters)
      .map((r, i) => ({ ...r, step: constraints[i].step }))
    const statsOf = (arts: TeamArtifacts) => {
      const stats = teamStats(arts, mainStatAssumptionLevel)
      return (name: string) => stats[name] ?? (held.has(name) ? 1 : 0)
    }
    const damageOf = (
      to: FormulaTape,
      filler: TapeFiller,
      varies: (column: string) => boolean
    ) =>
      to.add(
        ...collectTerms(
          to,
          terms.map(({ step, hits }) => ({
            step: filler.copy(step),
            hits: hits * scale,
          })),
          varies
        )
      )
    /** The formulas of `characterKey`'s stats around the others' builds */
    const around = (arts: TeamArtifacts, characterKey: CharacterKey) => {
      const own = `${characterKey}|`
      const given = statsOf({ ...arts, [characterKey]: [] })
      const to = new FormulaTape()
      const filler = new TapeFiller(tape, to)
      filler.fill((name) => (name.startsWith(own) ? undefined : given(name)))
      filler.rename((name) => name.slice(own.length))
      return { to, filler }
    }
    return {
      evaluate(arts) {
        const result: TeamOptEvaluation = {
          total: 0,
          members: {},
          attacks: {},
          unmet: {},
        }
        for (const { characterKey } of members) {
          result.members[characterKey] = 0
          result.attacks[characterKey] = (attacks[characterKey] ?? []).map(
            () => 0
          )
        }
        const values = tapeValues(tape, tape.columns.map(statsOf(arts)))
        for (const { characterKey, attack, hits, step } of parts) {
          const value = values[step] * hits || 0
          result.total += value
          result.members[characterKey]! += value
          result.attacks[characterKey]![attack] += value
        }
        const counts = new Map<CharacterKey, number>()
        for (const { characterKey, path, min, step } of required) {
          const index = counts.get(characterKey) ?? 0
          counts.set(characterKey, index + 1)
          const value = values[step]
          if (value >= min) continue
          ;(result.unmet[characterKey] ??= []).push(index)
          ;((result.shortfalls ??= {})[characterKey] ??= []).push({
            path,
            value,
            min,
          })
        }
        return result
      },
      problem(arts, characterKey) {
        const { to, filler } = around(arts, characterKey)
        const damage = damageOf(to, filler, () => true)
        const steps = required.map((r) => filler.copy(r.step))
        const [objective, ...values] = to.formulas([damage, ...steps])
        const problem = memberProblem(
          characterKey,
          objective,
          required.map((r, i) => ({ ...r, value: values[i] }))
        )
        keepGraph(
          problem,
          tapeFormulaIR(to, [
            damage,
            ...steps.filter((step) => !to.isConstant(step)),
          ])
        )
        return problem
      },
      minimums(arts, characterKey) {
        const own = required.filter((r) => r.characterKey === characterKey)
        if (!own.length) return []
        const { to, filler } = around(arts, characterKey)
        const values = to.formulas(own.map((r) => filler.copy(r.step)))
        return own
          .map(({ min, path }, i) => ({ value: values[i], min, path }))
          .filter(({ value }) => value.operation !== 'const')
      },
      whole: () => ({
        graph: graphOf(formula),
        requirements: required,
        held,
        scale,
      }),
    }
  }

  return (play: PlayWith): TeamFormulas | undefined => {
    if (failed) return undefined
    try {
      return formulasWith(play)
    } catch {
      failed = true
      return undefined
    }
  }
}
