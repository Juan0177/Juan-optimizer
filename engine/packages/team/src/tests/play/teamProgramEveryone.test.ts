/** One formula of everyone's artifacts and weapons (`everyone`) against the team calculated for each */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type {
  ArtifactSetKey,
  CharacterKey,
  MainStatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allSubstatKeys,
  artSlotMainKeys,
} from '@genshin-optimizer/gi/consts'
import type {
  ICachedArtifact,
  ICachedWeapon,
  LoadoutDatum,
  StatFilters,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import { dataObjForArtifact, tapeValues } from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { constValue, teamRotationNodes } from '../../objective'
import { teamRuleConditionals } from '../../ruleConditionals'
import { createTeamProgram } from '../../teamProgram'
import { addBuffStates } from '../../teamProgramPlay'

const members = ['Bennett', 'Xiangling', 'Sucrose', 'Aino'] as const
const weaponsOf: Record<(typeof members)[number], WeaponKey[]> = {
  Bennett: ['SkywardBlade', 'AquilaFavonia', 'FavoniusSword'],
  Xiangling: ['TheCatch', 'StaffOfHoma'],
  // (one gives the team Elemental Mastery, one its attack)
  Sucrose: ['SacrificialFragments', 'ThrillingTalesOfDragonSlayers'],
  Aino: ['SacrificialGreatsword'],
}
const sets: ArtifactSetKey[] = [
  'NoblesseOblige',
  'EmblemOfSeveredFate',
  'ViridescentVenerer',
]

function numbers(seed: number) {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

const attacks: TeamOpt['attacks'] = {
  Bennett: [{ path: ['burst', 'dmg'], hits: 1, hitMode: 'avgHit' }],
  Xiangling: [
    {
      path: ['burst', 'dmgNado'],
      hits: 6,
      hitMode: 'avgHit',
      states: [
        { owner: 'Bennett', path: ['Bennett', 'burst'], value: 'on' },
        { owner: 'Bennett', path: ['NoblesseOblige', 'set4'], value: 'on' },
        {
          owner: 'Sucrose',
          path: ['ThrillingTalesOfDragonSlayers', 'Legacy'],
          value: 'on',
        },
      ],
      limits: [
        { owner: 'Bennett', path: ['Bennett', 'burst'], hits: 4 },
        { owner: 'Bennett', path: ['NoblesseOblige', 'set4'], hits: 5 },
      ],
    },
    { path: ['skill', 'press'], hits: 4, hitMode: 'critHit' },
  ],
  Sucrose: [{ path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' }],
  Aino: [{ path: ['burst', 'ballDmg'], hits: 3, hitMode: 'avgHit' }],
} as TeamOpt['attacks']

function setup() {
  const next = numbers(7)
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const weapon = (
    key: WeaponKey,
    refinement: ICachedWeapon['refinement'] = 1
  ): ICachedWeapon => ({
    id: `${key}-${refinement}`,
    key,
    level: 90,
    ascension: 6,
    refinement,
    location: '',
    lock: false,
  })
  const teamCharIds = members.map((key) => {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: 0,
    })
    return database.teamChars.new(key)
  })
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
  const build = (): ICachedArtifact[] => {
    const setKey = pick(sets)
    return allArtifactSlotKeys.map((slotKey, i) => {
      const mainStatKey: MainStatKey = pick(artSlotMainKeys[slotKey])
      return {
        id: `${slotKey}-${next()}`,
        setKey: i < 4 ? setKey : pick(sets),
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
          .map((key) => {
            const value = key.endsWith('_') ? 7.8 : 39
            return { key, value, accurateValue: value, rolls: [] }
          }),
      } as unknown as ICachedArtifact
    })
  }
  const filter = (value: number, stat = 'enerRech_'): StatFilters => ({
    [JSON.stringify(['basic', stat])]: [{ value, disabled: false }],
  })
  const statFilters = {
    Bennett: filter(180),
    Xiangling: filter(1800, 'atk'),
    Aino: filter(300),
  }
  return { build, database, pick, statFilters, teamId, weapon }
}

const near = (a: number, b: number) =>
  expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(b)))

describe('a rotation as one formula of everyone’s artifacts and weapons', () => {
  const { build, database, pick, statFilters, teamId, weapon } = setup()
  const open = members.filter((key) => key !== 'Aino')
  const mayHold = Object.fromEntries(
    open.map((key) => [
      key,
      weaponsOf[key].flatMap((w) => [weapon(w), weapon(w, 5)]),
    ])
  ) as Partial<Record<CharacterKey, ICachedWeapon[]>>
  const states = new Map()
  addBuffStates(states, attacks)
  const program = createTeamProgram(
    database,
    teamId,
    'F',
    { extraConditionals: teamRuleConditionals(database, teamId, attacks) },
    mayHold,
    states
  )!
  const formula = program.everyone({
    play: program.plan(attacks),
    statFilters,
  })
  /** The formula with some builds and weapons */
  const valuesWith = (
    arts: Partial<Record<CharacterKey, ICachedArtifact[]>>,
    weapons: Partial<Record<CharacterKey, ICachedWeapon>>
  ) => {
    const reads = new Map<string, number>()
    const add = (name: string, value: number) =>
      reads.set(name, (reads.get(name) ?? 0) + value)
    for (const [key, pieces] of Object.entries(arts))
      for (const art of pieces ?? []) {
        const { art: stats, artSet } = dataObjForArtifact(art)
        for (const [stat, node] of Object.entries({ ...stats, ...artSet }))
          if ('operation' in node)
            add(`${key}|${stat}`, constValue(node as OptNode))
      }
    for (const key of open) add(program.held(key, weapons[key]), 1)
    const { tape } = formula
    return tapeValues(
      tape,
      tape.columns.map((name) => reads.get(name) ?? 0)
    )
  }

  it('is the damage of each attack and what is asked for, whatever they wear and hold', () => {
    const totals = new Set<number>()
    for (let i = 0; i < 40; i++) {
      const arts = Object.fromEntries(open.map((key) => [key, build()]))
      const weapons = Object.fromEntries(
        open.map((key) => [key, pick(mayHold[key]!)])
      )
      const direct = teamRotationNodes(database, teamId, 'F', {
        arts,
        attacks,
        statFilters,
        weapons,
      })!
      const values = valuesWith(arts, weapons)
      const total = direct.terms.reduce((sum, t) => sum + constValue(t.node), 0)
      expect(direct.terms.every((t) => constValue(t.node) > 0)).toBe(true)
      expect(direct.constraints).toHaveLength(3)
      totals.add(Math.round(total))
      near(
        formula.terms.reduce((sum, t) => sum + values[t.step] * t.hits, 0),
        total
      )
      for (const key of members)
        attacks[key]!.forEach((_, attack) => {
          const of = (
            list: readonly { characterKey: string; attack: number }[]
          ) => list.filter((t) => t.characterKey === key && t.attack === attack)
          near(
            (of(formula.attacks) as typeof formula.attacks).reduce(
              (sum, t) => sum + values[t.step] * t.hits,
              0
            ),
            (of(direct.terms) as typeof direct.terms).reduce(
              (sum, t) => sum + constValue(t.node),
              0
            )
          )
        })
      expect(
        formula.constraints.map(({ characterKey, path, min }) => [
          characterKey,
          path,
          min,
        ])
      ).toEqual(
        direct.constraints.map(({ characterKey, path, min }) => [
          characterKey,
          path,
          min,
        ])
      )
      formula.constraints.forEach(({ step }, j) =>
        near(values[step], constValue(direct.constraints[j].value))
      )
    }
    expect(totals.size).toBeGreaterThan(30)
  })

  it('has nothing of a member that keeps its loadout’s build open', () => {
    expect(formula.tape.columns.some((name) => name.startsWith('Aino|'))).toBe(
      false
    )
    expect(
      formula.tape.columns.some((name) => name.startsWith('Bennett|'))
    ).toBe(true)
    expect(() =>
      program.held('Aino', weapon('SacrificialGreatsword'))
    ).toThrow()
  })

  it('tells what is asked for again with other amounts, in the same order', () => {
    const more = {
      ...statFilters,
      Bennett: {
        [JSON.stringify(['basic', 'enerRech_'])]: [
          { value: 220, disabled: false },
        ],
      },
    }
    const asked = program.requirements(more)
    expect(asked.map(({ characterKey }) => characterKey)).toEqual(
      formula.constraints.map(({ characterKey }) => characterKey)
    )
    expect(asked[0].min).toBeCloseTo(2.2)
    expect(formula.constraints[0].min).toBeCloseTo(1.8)
  })
})
