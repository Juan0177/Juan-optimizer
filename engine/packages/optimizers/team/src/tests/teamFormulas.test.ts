/**
 * The team's formulas with every member's artifacts as variables (`createTeamFormulas`) against the
 * team calculated for each question: on a played rotation with a shared reaction, set effects worn
 * and as candidates, a theorycraft member, and requirements some builds miss.
 */
import { teamRotationNodes } from '@genshin-optimizer/engine/team'
import { describe, expect, it, vi } from 'vitest'
import {
  evaluateNodes,
  evaluateTeamRotation,
  triggeredDamage,
} from '../evaluate'
import {
  createFormulaCache,
  createTeamFormulas,
  damageNode,
  memberProblem,
  type TeamFormulas,
} from '../teamFormulas'
import { formulaTeam, members, near, sets } from './formulaTeam'

describe('createTeamFormulas', () => {
  const { database, teamId, settings, variable, build, builds } = formulaTeam()
  const scale = 0.9
  const formulas = createTeamFormulas({
    database,
    teamId,
    attacks: settings.attacks,
    nodes: teamRotationNodes(database, teamId, 'F', {
      ...settings,
      dyn: variable,
      arts: {},
    })!,
    scale,
    mainStatAssumptionLevel: 0,
  })

  it('plays a shared reaction, with set effects as candidates', () => {
    const attacks = Object.values(settings.attacks).flat()
    expect(attacks.some((a) => a?.reactionContributors?.length)).toBe(true)
    expect(
      attacks.some((a) =>
        a?.states?.some((s) => (sets as string[]).includes(s.path[0]))
      )
    ).toBe(true)
  })

  it("evaluates any builds as the team's own calculation does", () => {
    let missed = 0
    for (let i = 0; i < 25; i++) {
      const arts = builds()
      const direct = evaluateTeamRotation(database, teamId, 'F', {
        ...settings,
        arts,
      })!
      const found = formulas.evaluate(arts)
      near(found.total, direct.total)
      for (const key of members) {
        near(found.members[key]!, triggeredDamage(direct, key))
        expect(found.attacks[key]!.length).toBe(direct.attacks[key]!.length)
        found.attacks[key]!.forEach((v, j) => {
          near(v, direct.attacks[key]![j])
        })
      }
      expect(found.unmet).toEqual(direct.unmet)
      expect(Object.keys(found.shortfalls ?? {})).toEqual(
        Object.keys(direct.shortfalls ?? {})
      )
      if (found.unmet.Ineffa) missed++
    }
    expect(missed).toBeGreaterThan(0)
    expect(missed).toBeLessThan(25)
  })

  it("gives each member's problem around the others' builds", () => {
    for (let i = 0; i < 4; i++) {
      const arts = builds()
      for (const key of variable) {
        const nodes = teamRotationNodes(database, teamId, 'F', {
          ...settings,
          dyn: key,
          arts,
        })!
        const direct = memberProblem(
          key,
          damageNode(nodes, scale),
          nodes.constraints
        )
        const found = formulas.problem(arts, key)
        const listed = ({ constraints }: typeof found) =>
          constraints.map(({ characterKey, min, path }) => ({
            characterKey,
            min,
            path,
          }))
        expect(listed(found)).toEqual(listed(direct))
        expect(found.unmetOthers).toEqual(direct.unmetOthers)
        expect(found.unmetOthers.has('Aino')).toBe(true)
        for (let j = 0; j < 10; j++) {
          const own = build()
          const at = ({ objective, constraints }: typeof found) =>
            evaluateNodes(
              [objective, ...constraints.map((c) => c.value)],
              own,
              0
            )
          const expected = at(direct)
          at(found).forEach((v, k) => {
            near(v, expected[k])
          })
        }
      }
    }
  })
})

describe('createFormulaCache', () => {
  const made = (name: string) => ({ name }) as unknown as TeamFormulas

  it("builds a play's formulas once", () => {
    const formulasOf = createFormulaCache()
    const build = vi.fn(() => made('a'))
    const first = formulasOf('a', build)
    expect(first).toEqual(made('a'))
    expect(formulasOf('a', build)).toBe(first)
    expect(build).toHaveBeenCalledTimes(1)
  })

  it('remembers a play whose formulas cannot be built', () => {
    const formulasOf = createFormulaCache()
    const build = vi.fn(() => undefined)
    expect(formulasOf('a', build)).toBeUndefined()
    expect(formulasOf('a', build)).toBeUndefined()
    expect(build).toHaveBeenCalledTimes(1)
  })

  it('keeps the plays asked for last', () => {
    const formulasOf = createFormulaCache()
    const build = vi.fn(() => made('x'))
    for (let i = 0; i < 24; i++) formulasOf(`${i}`, build)
    formulasOf('0', build)
    expect(build).toHaveBeenCalledTimes(24)
    formulasOf('new', build)
    formulasOf('0', build)
    expect(build).toHaveBeenCalledTimes(25)
    formulasOf('1', build)
    expect(build).toHaveBeenCalledTimes(26)
  })
})
