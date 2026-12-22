/**
 * The team's formulas with every member's artifacts as variables (`createTeamFormulas`) against the
 * team calculated for each question: on a played rotation with a shared reaction, set effects worn
 * and as candidates, a theorycraft member, and requirements some builds miss.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  teamOptMembers,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  MainStatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allSubstatKeys,
  artSlotMainKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type {
  ICachedArtifact,
  LoadoutDatum,
  StatFilters,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it, vi } from 'vitest'
import { evaluateNodes, evaluateTeamRotation } from '../evaluate'
import { teamOptRotationForRun } from '../runTeam'
import {
  createFormulaCache,
  createTeamFormulas,
  damageNode,
  memberProblem,
  type TeamFormulas,
} from '../teamFormulas'

const members: CharacterKey[] = ['Flins', 'Ineffa', 'Aino', 'Sucrose']
const weapons = {
  Flins: 'PrimordialJadeWingedSpear',
  Ineffa: 'FavoniusLance',
  Aino: 'SacrificialGreatsword',
  Sucrose: 'SacrificialFragments',
} as const
const sets: ArtifactSetKey[] = [
  'NoblesseOblige',
  'ViridescentVenerer',
  'TenacityOfTheMillelith',
  'GildedDreams',
]

/** A repeatable generator of numbers from 0 to 1 */
function numbers(seed: number) {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

function team() {
  const next = numbers(3)
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of members) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    database.weapons.new({
      key: weapons[key as keyof typeof weapons],
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
  }
  for (const setKey of sets)
    for (const slotKey of allArtifactSlotKeys)
      for (let i = 0; i < 3; i++) {
        const mainStatKey: MainStatKey = pick(artSlotMainKeys[slotKey])
        database.arts.new({
          setKey,
          slotKey,
          level: 20,
          rarity: 5,
          mainStatKey,
          location: '',
          lock: false,
          substats: [...allSubstatKeys]
            .filter((key) => key !== mainStatKey)
            .sort(() => next() - 0.5)
            .slice(0, 4)
            .map((key) => ({ key, value: key.endsWith('_') ? 7.8 : 39 })),
        })
      }
  const teamCharIds = members.map((key) => database.teamChars.new(key))
  const buildTcId = database.buildTcs.new({
    characterKey: 'Aino',
    weapon: {
      key: 'SacrificialGreatsword',
      level: 90,
      ascension: 6,
      refinement: 1,
    },
    artifact: {
      slots: {},
      substats: { type: 'max', stats: { eleMas: 200 }, rarity: 5 },
      sets: { Instructor: 4 },
    },
  } as never)
  const teamId = database.teams.new({
    loadoutData: teamCharIds.map((teamCharId, i) =>
      members[i] === 'Aino'
        ? { teamCharId, buildType: 'tc', buildTcId }
        : { teamCharId }
    ) as LoadoutDatum[],
  })
  const teamOpt = { ...initTeamOpt(), attacks: {} }
  const played = teamOptRotationForRun(database, {
    teamId,
    gender: 'F',
    teamOpt,
    rotation: {
      names: members.map((characterKey) => ({
        characterKey,
        name: characterKey,
      })),
      text: 'Ineffa E Q -> Aino E Q -> Sucrose E -> Flins E N3 N3 Q N3 -> Ineffa',
      opener: '',
      timing: { rotations: 1, edits: {} },
      frameData: {},
    },
  })!
  const filter = (value: number): StatFilters => ({
    [JSON.stringify(['basic', 'enerRech_'])]: [{ value, disabled: false }],
  })
  const settings = {
    attacks: played.base.attacks,
    mainStatAssumptionLevel: 0,
    statFilters: { Flins: filter(110), Ineffa: filter(140), Aino: filter(300) },
  }
  const variable = teamOptMembers(database, teamId)
    .filter((m) => !m.isTc)
    .map((m) => m.characterKey)
  const bySlot = allArtifactSlotKeys.map((slotKey) =>
    database.arts.values.filter((art) => art.slotKey === slotKey)
  )
  /** Mostly four of a set, sometimes with a piece missing */
  const build = (): ICachedArtifact[] => {
    const setKey = pick(sets)
    return bySlot.flatMap((arts, i) =>
      next() < 0.05
        ? []
        : [pick(i < 4 ? arts.filter((art) => art.setKey === setKey) : arts)]
    )
  }
  const builds = () =>
    Object.fromEntries(variable.map((key) => [key, build()])) as Partial<
      Record<CharacterKey, ICachedArtifact[]>
    >
  return { database, teamId, settings, variable, build, builds }
}

const near = (a: number, b: number) =>
  expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(b)))

describe('createTeamFormulas', () => {
  const { database, teamId, settings, variable, build, builds } = team()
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
        near(found.members[key]!, direct.members[key]!)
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

  it("builds a play's formulas when it is asked for again, once", () => {
    const formulasOf = createFormulaCache(false)
    const build = vi.fn(() => made('a'))
    expect(formulasOf('a', build)).toBeUndefined()
    expect(build).not.toHaveBeenCalled()
    const first = formulasOf('a', build)
    expect(first).toEqual(made('a'))
    expect(formulasOf('a', build)).toBe(first)
    expect(build).toHaveBeenCalledTimes(1)
  })

  it('builds at once when one play serves the run', () => {
    expect(createFormulaCache(true)('a', () => made('a'))).toEqual(made('a'))
  })

  it('remembers a play whose formulas cannot be built', () => {
    const formulasOf = createFormulaCache(true)
    const build = vi.fn(() => undefined)
    expect(formulasOf('a', build)).toBeUndefined()
    expect(formulasOf('a', build)).toBeUndefined()
    expect(build).toHaveBeenCalledTimes(1)
  })

  it('keeps the last few plays only', () => {
    const formulasOf = createFormulaCache(true)
    const build = vi.fn(() => made('x'))
    for (const play of ['a', 'b', 'c', 'd', 'a', 'e', 'a'])
      formulasOf(play, build)
    expect(build).toHaveBeenCalledTimes(5)
    formulasOf('b', build)
    expect(build).toHaveBeenCalledTimes(6)
  })
})
