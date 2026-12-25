/** A member's conditionals in several buff contexts at once, against each context on its own */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { ArtCharDatabase, type LoadoutDatum } from '@genshin-optimizer/gi/db'
import type {
  ConstantNode,
  ReadNode,
  StrNode,
  ThresholdNode,
} from '@genshin-optimizer/gi/wr'
import { beforeEach, describe, expect, it } from 'vitest'
import { buffSwitches } from '../../buffSwitches'
import type { BuffContext, TeamDataOverrides } from '../../data'
import {
  buffContextKey,
  getTeamDataInStates,
  getTeamDataWith,
} from '../../data'
import type { BuffRef } from '../../members'
import { getTeamDataSelect } from '../../teamDataSelect'

const conditional = {
  Bennett: { burst: 'on', a1: 'on' },
  NoblesseOblige: { set4: '4' },
  TheWidsith: { passive: 'atk' },
}
/** (a member's sheet among them: the team's comes over it) */
const teamConditional = {
  resonance: { Pyro: 'on' },
  Xiangling: { pyro: 'on' },
} as unknown as NonNullable<TeamDataOverrides['teamConditional']>

describe('buff contexts', () => {
  let db: ArtCharDatabase
  let teamId: string
  beforeEach(() => {
    db = new ArtCharDatabase(1, new SandboxStorage({}))
    const teamCharIds = (['Bennett', 'Xiangling'] as const).map((key) => {
      db.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
      return db.teamChars.new(key, {
        conditional: (key === 'Bennett'
          ? conditional
          : { Xiangling: { c1: 'on' } }) as never,
      })
    })
    teamId = db.teams.new({
      loadoutData: teamCharIds.map((teamCharId) => ({
        teamCharId,
      })) as LoadoutDatum[],
    })
  })

  /** What the data says of every conditional: its state, by `values` where it is a switch */
  const statesOf = (
    data: unknown,
    values: (key: string) => number | undefined = () => undefined
  ) => {
    const stateOf = (node: StrNode): string | undefined => {
      if (node.operation === 'const') return node.value
      // (a count: the state itself, as a number)
      if (node.operation === 'read') {
        const count = values(node.path[1])
        return count ? `${count}` : undefined
      }
      const [read, state, there, below] = (
        node as unknown as ThresholdNode<StrNode>
      ).operands
      return stateOf(
        values((read as ReadNode<number>).path[1])! >=
          (state as ConstantNode<number>).value
          ? there
          : below
      )
    }
    const found: Record<string, Record<string, StrNode>> = (
      data as { conditional?: never }[]
    ).find((d) => d.conditional)?.conditional ?? {}
    return Object.fromEntries(
      Object.entries(found)
        .map(([sheet, conds]) => [
          sheet,
          Object.fromEntries(
            Object.entries(conds)
              .map(([key, node]) => [key, stateOf(node)])
              .filter(([, state]) => state !== undefined)
          ),
        ])
        .filter(([, conds]) => Object.keys(conds as object).length)
    )
  }
  const on = (owner: string, path: string[], value: string) =>
    ({ owner, path, value }) as BuffContext['states'][number]
  const off = (owner: string, path: string[]) =>
    ({ owner, path }) as BuffContext['excluded'][number]

  const byKey = (all: BuffContext[]) =>
    new Map(all.map((context) => [buffContextKey(context), context]))

  const contexts: [string, BuffContext, object, object][] = [
    [
      'as saved',
      { states: [], excluded: [] },
      { ...conditional, ...teamConditional },
      { ...teamConditional },
    ],
    [
      'states changed, added and off, then buffs off',
      {
        states: [
          on('Bennett', ['Bennett', 'burst'], ''),
          on('Bennett', ['NoblesseOblige', 'set4'], '2'),
          on('Bennett', ['CrimsonWitchOfFlames', 'stack'], '3'),
          on('Bennett', ['SkywardHarp', 'missing'], ''),
        ],
        excluded: [
          off('Bennett', ['Bennett', 'a1']),
          off('team', ['resonance', 'Pyro']),
        ],
      },
      {
        NoblesseOblige: { set4: '2' },
        TheWidsith: conditional.TheWidsith,
        CrimsonWitchOfFlames: { stack: '3' },
        Xiangling: { pyro: 'on' },
      },
      { Xiangling: { pyro: 'on' } },
    ],
    [
      'an average keeps the variant picked, and counts where none is',
      {
        states: [
          on('Bennett', ['TheWidsith', 'passive'], 'avg'),
          on('Bennett', ['TheWidsith', 'other'], 'avg'),
        ],
        excluded: [],
      },
      {
        ...conditional,
        TheWidsith: { passive: 'atk', other: 'avg' },
        ...teamConditional,
      },
      { ...teamConditional },
    ],
    [
      "the team's sheet over the member's, even with nothing left in it",
      {
        states: [on('team', ['NoblesseOblige', 'set4'], '1')],
        excluded: [
          off('team', ['NoblesseOblige', 'set4']),
          off('team', ['Xiangling', 'pyro']),
        ],
      },
      {
        Bennett: conditional.Bennett,
        TheWidsith: conditional.TheWidsith,
        resonance: { Pyro: 'on' },
      },
      { resonance: { Pyro: 'on' } },
    ],
  ]

  it.each(contexts)('%s', (_, context, bennett, xiangling) => {
    const data = getTeamDataWith(db, teamId, {
      teamConditional,
      extraConditionals: {},
      ...context,
    })!
    expect(statesOf(data['Bennett'])).toEqual(bennett)
    expect(statesOf(data['Xiangling'])).toEqual(xiangling)
  })

  it('gives each context the same states when all are calculated at once', () => {
    const overrides: TeamDataOverrides = {
      teamConditional,
      extraConditionals: { Bennett: { GildedDreams: { passive: 'on' } } },
      conditionalOverrides: {
        Bennett: { Bennett: { a1: '' }, SkywardHarp: { missing: 'x' } },
      },
    }
    const all = contexts.map(([, context]) => context)
    const { covers, teamData, values } = getTeamDataSelect(
      db,
      teamId,
      overrides,
      byKey(all)
    )!
    for (const context of all) {
      const alone = getTeamDataWith(db, teamId, { ...overrides, ...context })!
      for (const key of ['Bennett', 'Xiangling'] as const)
        expect(statesOf(teamData[key], values(context))).toEqual(
          statesOf(alone[key])
        )
    }
    const another = on('Bennett', ['Bennett', 'a1'], 'new')
    expect(values({ excluded: [], states: [another] })).toBeUndefined()
    // (whether it knows a context, without its values: each list of states with each of buffs off)
    const lists = [...all.map(({ states }) => states), [another]]
    const offs = [
      ...all.map(({ excluded }) => excluded),
      [off('Xiangling', ['Xiangling', 'c1'])],
    ]
    for (const states of [...lists, ...lists])
      for (const excluded of offs) {
        const context = { states, excluded }
        expect(covers(context)).toBe(values(context) !== undefined)
      }
    // One set of states after another, on the same data
    for (const { excluded } of all) {
      const one = getTeamDataInStates(db, teamId, { ...overrides, excluded })!
      for (const { states } of [...all, ...all]) {
        const context = { states, excluded }
        const alone = getTeamDataWith(db, teamId, { ...overrides, ...context })!
        const conditionals = one.conditionals(states)
        for (const key of ['Bennett', 'Xiangling'] as const)
          expect(statesOf([{ conditional: conditionals[key] }])).toEqual(
            statesOf(alone[key])
          )
      }
    }
  })

  it('tells the switches as without the buffs of gear that does not count', () => {
    const all = contexts.map(([, context]) => context)
    const select = getTeamDataSelect(
      db,
      teamId,
      { teamConditional, extraConditionals: {} },
      byKey(all)
    )!
    const buffs = buffSwitches(select)
    const play = buffs.playContexts()
    const places = all.map(play.numberOf)
    expect(all.map(play.numberOf)).toEqual(places)
    const keys = [...select.switches.keys()]
    const numbers = keys.map((key) => buffs.numberOf(key)!)
    const gearOf = ({ owner, path }: BuffRef) => `${owner}|${path[0]}`
    const gear = [...new Set(all.flatMap(({ states }) => states.map(gearOf)))]
    expect(gear.length).toBeGreaterThan(2)
    for (let some = 0; some < 2 ** gear.length; some++) {
      const keep = (buff: BuffRef) => {
        const i = gear.indexOf(gearOf(buff))
        return i < 0 || !!(some & (1 << i))
      }
      const { columnIn } = buffs.where(keep)
      const columns = numbers.map((number) => columnIn(play, number))
      for (const [i, { excluded, states }] of all.entries()) {
        const left = select.values({
          excluded: excluded.filter(keep),
          states: states.filter(keep),
        })!
        expect(
          columns.map(({ values }) =>
            typeof values === 'number' ? values : values[places[i]]
          )
        ).toEqual(keys.map((key) => left(key)))
      }
      const told = (at: number) =>
        columns.map(({ values }) =>
          typeof values === 'number' ? values : values[at]
        )
      // (a place for each of a switch's values)
      for (const { values, places: own, most } of columns) {
        if (typeof values === 'number') continue
        const pairs = new Set(
          [...own].map((place, at) => `${place} ${values[at]}`)
        )
        expect(pairs.size).toBe(new Set(own).size)
        expect(pairs.size).toBe(new Set(values).size)
        expect(Math.min(...own)).toBeGreaterThanOrEqual(0)
        expect(Math.max(...own)).toBe(most)
      }
      const { settingOf, contexts: one } = play.settingsBy(columns)
      const settings = new Map(
        places.map((at) => [told(at).join(), settingOf[at]])
      )
      expect(new Set(settings.values()).size).toBe(settings.size)
      expect(one).toHaveLength(settings.size)
      for (const at of places) {
        expect(settings.get(told(at).join())).toBe(settingOf[at])
        expect(told(one[settingOf[at]])).toEqual(told(at))
      }
    }
  })

  it('leaves the saved conditionals as they are', () => {
    const saved = () =>
      db.teamChars.get(db.teams.get(teamId)!.loadoutData[0]!.teamCharId)!
        .conditional
    const before = structuredClone([saved(), teamConditional])
    getTeamDataSelect(
      db,
      teamId,
      { teamConditional },
      byKey(contexts.map(([, context]) => context))
    )
    expect([saved(), teamConditional]).toEqual(before)
  })
})
