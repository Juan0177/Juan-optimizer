import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import { compareScores } from '@genshin-optimizer/gi/solver'
import { describe, expect, it } from 'vitest'
import { createKqmRunSetMoves } from '../kqmRunSetMoves'
import type { KqmBuild } from '../kqmTypes'

type Parts = Parameters<typeof createKqmRunSetMoves>
type Team = Partial<Record<CharacterKey, KqmBuild>>

const members = ['Furina', 'Xingqiu', 'Bennett'] as const
const SETS: ArtifactSetKey[] = [
  'DeepwoodMemories',
  'EmblemOfSeveredFate',
  'GoldenTroupe',
]
const buildOf = (set: ArtifactSetKey) =>
  ({
    weapon: { key: 'FavoniusSword', refinement: 1 },
    sets: { [set]: 4 },
    mains: {},
    rolls: {},
  }) as unknown as KqmBuild
const setOf = (build: KqmBuild) => Object.keys(build.sets)[0] as ArtifactSetKey

/**
 * Each member's damage with each set, in the order of `members` and of `SETS`; the team gets `shared`
 * more while anyone wears Deepwood Memories, two of them no more than one. A member with `short`'s
 * set leaves the team short of Energy Recharge; making up for it costs `madeUp`. A team's damage
 * changes by `played` as the rotation plays with it, and by `tuned` with its Favonius's CRIT settled.
 * `others`: other weapons, each worth so much more to a member wearing one of the sets, and unmet for
 * the others.
 */
function movesOf(
  worn: ArtifactSetKey[],
  damage: number[][],
  {
    shared = 100,
    asked,
    lost = [],
    may = SETS,
    short,
    madeUp = 0,
    played = 0,
    tuned = 0,
    others = [],
  }: {
    shared?: number
    asked?: ArtifactSetKey
    lost?: CharacterKey[]
    may?: ArtifactSetKey[]
    short?: [CharacterKey, ArtifactSetKey]
    madeUp?: number
    played?: number
    tuned?: number
    others?: { ck: CharacterKey; set: ArtifactSetKey; more: number }[]
  } = {}
) {
  const builds: Team = Object.fromEntries(
    members.map((ck, i) => [ck, buildOf(worn[i])])
  )
  const weapons = others.map((_, i) => ({ key: `Other${i}`, refinement: 1 }))
  const byWeapon = (ck: CharacterKey, build: KqmBuild) => {
    const own = weapons.findIndex(({ key }) => key === build.weapon.key)
    if (own < 0) return 0
    return others[own].ck === ck && others[own].set === setOf(build)
      ? others[own].more
      : -50
  }
  const scoreOf = (team: Team) => ({
    total:
      members.reduce(
        (sum, ck, i) =>
          sum +
          damage[i][SETS.indexOf(setOf(team[ck]!))] +
          byWeapon(ck, team[ck]!),
        0
      ) +
      (members.some((ck) => setOf(team[ck]!) === 'DeepwoodMemories')
        ? shared
        : 0),
    deficit: short && setOf(team[short[0]]!) === short[1] ? 0.1 : 0,
  })
  const asMore = (team: Team, more: number) => {
    const { total } = scoreOf(team)
    return { total: total + more, deficit: 0 }
  }
  const tried: string[] = []
  const searched: string[] = []
  const asPlayed: string[] = []
  const { missedHandoff } = createKqmRunSetMoves(
    {
      optimized: members.map((characterKey) => ({ characterKey })),
      played: {
        value: { gearAnswers: asked && { Furina: { [`${asked}#4`]: true } } },
      },
    } as unknown as Parts[0],
    {
      builds,
      spaces: new Map(members.map((ck) => [ck, { four: may }])),
    } as unknown as Parts[1],
    {
      searchArtifacts: async (
        ck: CharacterKey,
        weapon: KqmBuild['weapon'],
        team: Team,
        options?: { setsList?: KqmBuild['sets'][] }
      ) => {
        const given = options?.setsList?.map((sets) => ({
          ...team[ck]!,
          sets,
        }))
        if (given) tried.push(`${setOf(given[0])} to ${ck}`)
        else searched.push(`${ck} ${weapon.key}`)
        return (given ?? SETS.map((set) => ({ ...buildOf(set), weapon })))
          .map((build) => ({ build, score: scoreOf({ ...team, [ck]: build }) }))
          .sort((a, b) => compareScores(a.score, b.score))
      },
    } as unknown as Parts[2],
    {
      settleFavDeficits: async (team: Team) => asMore(team, -madeUp),
      teamScore: async (team: Team) => scoreOf(team),
      withCritTuned: async (team: Team) =>
        tuned ? { team, score: asMore(team, played + tuned) } : undefined,
    },
    {
      asItPlays: async (team: Team) => {
        asPlayed.push(members.map((ck) => setOf(team[ck]!)).join())
        return { team, score: asMore(team, played) }
      },
    },
    {
      otherWeapons: (ck, excluded) =>
        (weapons as unknown as KqmBuild['weapon'][]).filter(
          ({ key }, i) => !excluded(key, others[i].ck !== ck)
        ),
    },
    (ck) => lost.includes(ck)
  )
  return { asPlayed, missedHandoff, searched, tried }
}

describe('a set handed to a teammate', () => {
  const worn: ArtifactSetKey[] = [
    'DeepwoodMemories',
    'EmblemOfSeveredFate',
    'EmblemOfSeveredFate',
  ]
  const damage = [
    [100, 90, 160],
    [100, 120, 110],
    [100, 110, 90],
  ]
  it('goes to whoever loses least by wearing it', async () => {
    const { missedHandoff, tried } = movesOf(worn, damage)
    const missed = await missedHandoff()
    expect(missed!.ck).toBe('Furina')
    expect(missed!.build.sets).toEqual({ GoldenTroupe: 4 })
    // (Bennett loses 10 by it, Xingqiu 20)
    expect(missed!.team!.Bennett!.sets).toEqual({ DeepwoodMemories: 4 })
    expect(missed!.team!.Xingqiu!.sets).toEqual({ EmblemOfSeveredFate: 4 })
    expect(missed!.gain).toBeCloseTo(50 / 430, 9)
    // (Emblem does nothing for a teammate: whoever wants it can take it as well)
    expect(tried).toEqual([
      'DeepwoodMemories to Xingqiu',
      'DeepwoodMemories to Bennett',
    ])
  })
  it('is tried for a set that the rotation goes by, too', async () => {
    const { missedHandoff, tried } = movesOf(worn, damage, {
      asked: 'EmblemOfSeveredFate',
    })
    await missedHandoff()
    expect(tried).toContain('EmblemOfSeveredFate to Furina')
  })
  it('is not one that lost before, nor a set that a teammate may not wear', async () => {
    const lost = movesOf(worn, damage, { lost: ['Furina'] })
    expect(await lost.missedHandoff()).toBeUndefined()
    const none = movesOf(worn, damage, { may: ['EmblemOfSeveredFate'] })
    expect(await none.missedHandoff()).toBeUndefined()
    expect(none.tried).toEqual([])
  })
  it('takes the giver’s set that leaves someone short, where the team makes up for it', async () => {
    const short: [CharacterKey, ArtifactSetKey] = ['Furina', 'GoldenTroupe']
    // (without it she takes Emblem: 20 less than the team now)
    const cheap = movesOf(worn, damage, { short, madeUp: 40 })
    const missed = await cheap.missedHandoff()
    expect(missed!.build.sets).toEqual({ GoldenTroupe: 4 })
    expect(missed!.gain).toBeCloseTo(10 / 430, 9)
    const dear = movesOf(worn, damage, { short, madeUp: 60 })
    expect(await dear.missedHandoff()).toBeUndefined()
  })
  it('is given up for another weapon, where it is a little behind', async () => {
    // (Deepwood costs Bennett 10, Xingqiu 20: Furina's Emblem makes up for none of it)
    const near = [
      [100, 100, 90],
      [100, 120, 110],
      [100, 110, 90],
    ]
    const others = [
      { ck: 'Bennett', set: 'GoldenTroupe', more: 99 },
      { ck: 'Furina', set: 'GoldenTroupe', more: 35 },
    ] as const
    const better = movesOf(worn, near, { others: [...others] })
    const missed = await better.missedHandoff()
    expect(missed!.ck).toBe('Furina')
    expect(missed!.build.weapon.key).toBe('Other1')
    expect(missed!.build.sets).toEqual({ GoldenTroupe: 4 })
    expect(missed!.team!.Bennett!.sets).toEqual({ DeepwoodMemories: 4 })
    expect(missed!.gain).toBeCloseTo(15 / 430, 9)
    // (Xingqiu's hand-over is 20 of 430 behind: too far)
    expect(better.searched).toEqual([
      'Furina FavoniusSword',
      'Furina FavoniusSword',
      'Furina Other1',
    ])
    const none = movesOf(worn, damage, { others: [...others] })
    expect((await none.missedHandoff())!.build.weapon.key).toBe('FavoniusSword')
    expect(none.searched).toHaveLength(2)
  })
  it('counts as the rotation plays with it, where it is a little behind', async () => {
    // (Deepwood costs Bennett 10, and Furina gains 8 by Emblem: 2 of 430 behind; Xingqiu loses 20)
    const near = [
      [100, 108, 90],
      [100, 120, 110],
      [100, 110, 90],
    ]
    const better = movesOf(worn, near, { played: 5 })
    const missed = await better.missedHandoff()
    expect(missed!.team!.Bennett!.sets).toEqual({ DeepwoodMemories: 4 })
    expect(missed!.gain).toBeCloseTo(3 / 430, 9)
    expect(better.asPlayed).toEqual([
      'EmblemOfSeveredFate,EmblemOfSeveredFate,DeepwoodMemories',
    ])
    const worse = movesOf(worn, near, { played: 1 })
    expect(await worse.missedHandoff()).toBeUndefined()
    // (and with the CRIT Rate that spares the team some Energy Recharge)
    const tuned = movesOf(worn, near, { played: 1, tuned: 2 })
    expect((await tuned.missedHandoff())!.gain).toBeCloseTo(1 / 430, 9)
    const far = movesOf(worn, near, { played: -2, tuned: 9 })
    expect(await far.missedHandoff()).toBeUndefined()
  })
})
