/**
 * Every play's formulas from one calculation of the team (`createPlayFormulas`) against the team
 * calculated for each question, with several weapons for each member.
 */
import {
  canWield,
  teamOptMembers,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import { graphValues } from '@genshin-optimizer/gi/solver'
import { describe, expect, it } from 'vitest'
import {
  evaluateNodes,
  evaluateTeamRotation,
  triggeredDamage,
} from '../evaluate'
import type { PlayWith } from '../playFormulas'
import { createPlayFormulas } from '../playFormulas'
import { damageNode, memberProblem, teamStats } from '../teamFormulas'
import { formulaTeam, members, near } from './formulaTeam'
import { localSolve } from './teamOptCertificate'

type Weapons = Partial<Record<CharacterKey, ICachedWeapon>>

const { build, builds, database, pick, played, settings, teamId, variable } =
  formulaTeam([
    { key: 'StaffOfTheScarletSands', refinement: 1 },
    { key: 'Deathmatch', refinement: 3 },
    { key: 'FavoniusLance', refinement: 5 },
    // (left out of the choice: the team's play has no times for it, so it is played on its own)
    { key: 'ThrillingTalesOfDragonSlayers', refinement: 5, ticked: false },
    { key: 'SacrificialFragments', refinement: 5 },
    { key: 'MappaMare', refinement: 2 },
  ])
const scale = 0.9
const wieldable = (key: CharacterKey) =>
  database.weapons.values.filter((weapon) => canWield(key, weapon))
const team = teamOptMembers(database, teamId)
const create = () =>
  createPlayFormulas({
    database,
    teamId,
    gender: 'F',
    members: team,
    settings: { mainStatAssumptionLevel: 0 },
    // (one is left for the formulas to meet later)
    weapons: Object.fromEntries(
      variable.map((key) => [
        key,
        wieldable(key).filter((weapon) => weapon.key !== 'MappaMare'),
      ])
    ),
    mainStatAssumptionLevel: 0,
  })
const { statFilters } = settings
const withWeapons = (weapons: Weapons): PlayWith => ({
  attacks: played.forWeapons!(weapons)!.attacks,
  weapons,
  statFilters,
  scale,
})
/** Each weapon at least once, with others at random */
const everyWeapon = variable.flatMap((key) =>
  wieldable(key).map((weapon) => ({
    ...Object.fromEntries(
      variable.map((other) => [other, pick(wieldable(other))])
    ),
    [key]: weapon,
  }))
) as Weapons[]
const direct = (play: PlayWith) => ({
  attacks: play.attacks,
  weapons: play.weapons,
  statFilters: play.statFilters,
  mainStatAssumptionLevel: 0,
})

describe('createPlayFormulas', () => {
  const formulasOf = create()

  it('plays more than one rotation, and weapons that count only while held', () => {
    const plays = new Set(everyWeapon.map((w) => withWeapons(w).attacks))
    expect(plays.size).toBeGreaterThan(1)
    const arts = builds()
    const totals = everyWeapon.map(
      (weapons) => formulasOf(withWeapons(weapons))!.evaluate(arts).total
    )
    const different = new Set(
      everyWeapon.map((weapons) =>
        variable.map((key) => weapons[key]!.id).join()
      )
    )
    expect(new Set(totals).size).toBe(different.size)
  })

  it("evaluates any builds and weapons as the team's own calculation does", () => {
    let missed = 0
    for (const weapons of everyWeapon) {
      const play = withWeapons(weapons)
      const formulas = formulasOf(play)!
      for (let i = 0; i < 3; i++) {
        const arts = builds()
        const expected = evaluateTeamRotation(database, teamId, 'F', {
          ...direct(play),
          arts,
        })!
        const found = formulas.evaluate(arts)
        near(found.total, expected.total)
        for (const key of members) {
          near(found.members[key]!, triggeredDamage(expected, key))
          expect(found.attacks[key]!.length).toBe(expected.attacks[key]!.length)
          found.attacks[key]!.forEach((value, j) => {
            near(value, expected.attacks[key]![j])
          })
        }
        expect(found.unmet).toEqual(expected.unmet)
        expect(Object.keys(found.shortfalls ?? {}).sort()).toEqual(
          Object.keys(expected.shortfalls ?? {}).sort()
        )
        for (const [key, list] of Object.entries(expected.shortfalls ?? {}))
          list.forEach(({ path, value, min }, j) => {
            const own = found.shortfalls![key as CharacterKey]![j]
            expect([own.path, own.min]).toEqual([path, min])
            near(own.value, value)
          })
        if (found.unmet.Ineffa) missed++
      }
    }
    expect(missed).toBeGreaterThan(0)
    expect(missed).toBeLessThan(everyWeapon.length * 3)
  })

  it("gives each member's problem and requirements around the others' builds", () => {
    for (const weapons of everyWeapon) {
      const play = withWeapons(weapons)
      const formulas = formulasOf(play)!
      const arts = builds()
      const key = pick(variable)
      const nodes = teamRotationNodes(database, teamId, 'F', {
        ...direct(play),
        dyn: key,
        arts,
      })!
      const expected = memberProblem(
        key,
        damageNode(nodes, scale),
        nodes.constraints
      )
      const found = formulas.problem(arts, key)
      const named = (list: { min: number; path: string[] }[]) =>
        list.map(({ min, path }) => ({ min, path }))
      expect(found.constraints.map((c) => c.characterKey)).toEqual(
        expected.constraints.map((c) => c.characterKey)
      )
      expect(named(found.constraints)).toEqual(named(expected.constraints))
      expect(found.unmetOthers).toEqual(expected.unmetOthers)
      const own = found.constraints.filter((c) => c.characterKey === key)
      const minimums = formulas.minimums!(arts, key)
      expect(named(minimums)).toEqual(named(own))
      for (let j = 0; j < 5; j++) {
        const worn = build()
        const at = ({ objective, constraints }: typeof found) =>
          evaluateNodes(
            [objective, ...constraints.map((c) => c.value)],
            worn,
            0
          )
        const values = at(found)
        at(expected).forEach((value, k) => {
          near(values[k], value)
        })
        const alone = evaluateNodes(
          minimums.map((c) => c.value),
          worn,
          0
        )
        own.forEach((c, k) => {
          near(alone[k], values[found.constraints.indexOf(c) + 1])
        })
      }
    }
  })

  it("is searched as the team's own calculation is", async () => {
    // (few pieces with few stats: some lack those a formula adds up)
    for (const weapons of everyWeapon.slice(0, 4)) {
      const play = withWeapons(weapons)
      const arts = builds()
      for (const key of variable) {
        const nodes = teamRotationNodes(database, teamId, 'F', {
          ...direct(play),
          dyn: key,
          arts,
        })!
        const expected = memberProblem(
          key,
          damageNode(nodes, scale),
          nodes.constraints
        )
        const best = (problem: typeof expected) =>
          localSolve({
            characterKey: key,
            arts: [...database.arts.values],
            objective: problem.objective,
            constraints: problem.constraints.filter(
              (c) => c.characterKey === key
            ),
            exclusion: {},
            mainStatAssumptionLevel: 0,
          })
        const found = await best(formulasOf(play)!.problem(arts, key))
        const wanted = await best(expected)
        expect(wanted).toBeDefined()
        near(found!.value, wanted!.value)
      }
    }
  })

  it("gives the damage and the requirements as one graph of everyone's pieces and weapons", () => {
    const graphs = new Set<unknown>()
    for (const weapons of everyWeapon) {
      const formulas = formulasOf(withWeapons(weapons))!
      const { graph, held, requirements, scale: times } = formulas.whole()
      graphs.add(graph)
      const valuesAt = graphValues(graph)
      for (let i = 0; i < 3; i++) {
        const arts = builds()
        const stats = teamStats(arts, 0)
        const [damage, ...values] = valuesAt(
          Float64Array.from(
            graph.columns,
            (column) => stats[column] ?? (held.has(column) ? 1 : 0)
          )
        )
        const found = formulas.evaluate(arts)
        near(damage * times, found.total * scale)
        const unmet = new Set(
          requirements.flatMap(({ characterKey, min }, j) =>
            values[j] >= min ? [] : [characterKey]
          )
        )
        expect([...unmet].sort()).toEqual(Object.keys(found.unmet).sort())
      }
    }
    // (one for all the weapons that a rotation is played the same with)
    expect(graphs.size).toBeLessThan(everyWeapon.length)
  })

  it('asks for as much as each set of weapons needs', () => {
    const weapons = everyWeapon[0]
    const play = withWeapons(weapons)
    const [path] = Object.keys(statFilters.Ineffa)
    const needs = (value: number) => ({
      ...play,
      statFilters: {
        ...statFilters,
        Ineffa: { [path]: [{ value, disabled: false }] },
      },
    })
    const arts = builds()
    const [low, high] = [1, 900].map((value) => formulasOf(needs(value))!)
    expect(low.evaluate(arts).unmet.Ineffa).toBeUndefined()
    expect(high.evaluate(arts).unmet.Ineffa).toEqual([0])
    expect(low.minimums!(arts, 'Ineffa').map((c) => c.min)).toEqual([
      expect.closeTo(0.01, 9),
    ])
    expect(high.minimums!(arts, 'Ineffa').map((c) => c.min)).toEqual([
      expect.closeTo(9, 7),
    ])
    const off = {
      ...play,
      statFilters: {
        ...statFilters,
        Ineffa: { [path]: [{ value: 900, disabled: true }] },
      },
    }
    expect(formulasOf(off)!.minimums!(arts, 'Ineffa')).toEqual([])
    expect(formulasOf(off)!.evaluate(arts).unmet.Ineffa).toBeUndefined()
  })

  it('knows no formulas of a member without a weapon', () => {
    const [weapons] = everyWeapon
    expect(
      formulasOf(withWeapons({ ...weapons, Flins: undefined }))
    ).toBeUndefined()
    expect(formulasOf(withWeapons(weapons))).toBeDefined()
  })

  it('leaves the run to the calculation of each team once one play fails', () => {
    const formulas = create()
    const play = withWeapons(everyWeapon[0])
    expect(formulas(play)).toBeDefined()
    const broken = {
      ...play,
      attacks: { Flins: [{ path: undefined }] },
    } as unknown as PlayWith
    expect(formulas(broken)).toBeUndefined()
    expect(formulas(play)).toBeUndefined()
  })
})
