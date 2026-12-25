import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { optionOrder } from '../kqmArtifacts'
import { createKqmRunNearOptions } from '../kqmRunNearOptions'
import {
  NEAR_ALIKE,
  NEAR_ALIKE_KIND,
  NEAR_KIND,
  NEAR_KINDS,
  NEAR_OPTIONS,
  NEAR_SHARE,
} from '../kqmSearchSizes'
import type { KqmBuild, KqmOption, KqmRanking } from '../kqmTypes'

type Parts = Parameters<typeof createKqmRunNearOptions>
type Team = Partial<Record<CharacterKey, KqmBuild>>

const buildOf = (key: WeaponKey): KqmBuild => ({
  weapon: { key, refinement: 1 },
  sets: { NoblesseOblige: 4 },
  mains: { sands: 'atk_', goblet: 'atk_', circlet: 'atk_' },
  rolls: {},
})
/** A total this much of the way from 1000 to what is too far below it */
const below = (part: number) => 1000 * (1 - NEAR_SHARE * part)
const optionOf = (
  key: WeaponKey,
  total: number,
  more: Partial<KqmOption> = {}
): KqmOption => ({ ...buildOf(key), total, unmet: false, ...more })

/**
 * Bennett holds Mistsplitter Reforged for 1000. `real`: the team's damage with each other weapon
 * on the rotation as it plays with it (absent: that is known already).
 */
function lookOf(
  weapons: KqmOption[],
  real: Partial<Record<WeaponKey, number>>,
  {
    kinds = {},
    lost = [],
    settling = false,
    short = [],
    team,
  }: {
    /** What the weapons do to the rotation that others do alike */
    kinds?: Partial<Record<WeaponKey, string>>
    lost?: WeaponKey[]
    settling?: boolean
    short?: WeaponKey[]
    team?: Team
  } = {}
) {
  const builds: Team = { Bennett: buildOf('MistsplitterReforged') }
  const rankings: Partial<Record<CharacterKey, KqmRanking>> = {
    Bennett: {
      sets: [optionOf('MistsplitterReforged', 1000)],
      weapons: [optionOf('MistsplitterReforged', 1000), ...weapons],
    },
  }
  const played: WeaponKey[] = []
  /** The teams played as their replay would be */
  const toStay: Team[] = []
  const caughtUp: WeaponKey[][] = []
  const { missedNearOption, onOwnPlay } = createKqmRunNearOptions(
    {
      builds,
      rankedMembers: [{ characterKey: 'Bennett' }],
      weaponsFor: () =>
        [...Object.keys(real), 'MistsplitterReforged'].map((key) => ({ key })),
    } as unknown as Parts[0],
    {
      effort: { settling },
      rankings,
      ownPlays: {
        kindOfPlay: (_: CharacterKey, { weapon }: KqmBuild) =>
          kinds[weapon.key],
        playsOtherwise: (_: CharacterKey, { weapon }: KqmBuild) =>
          weapon.key in real,
        of: async (state: Team, options: unknown) => {
          expect(options).toEqual({ itself: 'build', toStay: true })
          toStay.push({ ...state })
        },
      },
      searchArtifacts: async (
        _: CharacterKey,
        weapon: KqmBuild['weapon'],
        state: Team,
        options: unknown
      ) => {
        expect(options).toMatchObject({
          itself: 'build',
          ownSets: true,
          setsKept: 1,
        })
        expect(state.Bennett).toEqual(buildOf(weapon.key))
        played.push(weapon.key)
        const build = { ...state.Bennett!, rolls: { atk_: 3 } }
        const deficit = short.includes(weapon.key) ? 0.1 : 0
        return [{ build, score: { total: real[weapon.key], deficit } }]
      },
    } as unknown as Parts[1],
    {
      settleTeammates: async (_: CharacterKey, build: KqmBuild) =>
        team && {
          team,
          score: { total: real[build.weapon.key]! + 1, deficit: 0 },
        },
      teamScore: async () => ({ total: 1000, deficit: 0 }),
    } as unknown as Parts[2],
    {
      withCatchUp: async (_: CharacterKey, rows: KqmOption[]) => {
        rows.sort(optionOrder)
        caughtUp.push(rows.map((o) => o.weapon.key))
        return rows
      },
    } as unknown as Parts[3],
    (_, build) => lost.includes(build.weapon.key)
  )
  return { caughtUp, missedNearOption, onOwnPlay, played, rankings, toStay }
}

describe('ranked options near the best on their own play', () => {
  it('finds the best of those that are better than the rankings say', async () => {
    const team: Team = { Furina: buildOf('FavoniusSword') }
    const { caughtUp, missedNearOption, played } = lookOf(
      [
        optionOf('AquilaFavonia', below(0.5)),
        optionOf('SkywardBlade', below(0.9)),
        optionOf('PrimordialJadeCutter', below(0.7)),
      ],
      { AquilaFavonia: 1004, SkywardBlade: 1011, PrimordialJadeCutter: 990 },
      { team }
    )
    const missed = await missedNearOption()
    expect(played).toEqual([
      'AquilaFavonia',
      'PrimordialJadeCutter',
      'SkywardBlade',
    ])
    expect(missed).toMatchObject({
      ck: 'Bennett',
      build: { weapon: { key: 'SkywardBlade' }, rolls: { atk_: 3 } },
      team,
    })
    expect(missed!.gain).toBeCloseTo(0.012, 9)
    // (it is taken, and everything ranked again)
    expect(caughtUp).toEqual([])
  })

  it('puts right the rows of those that are not, below the build', async () => {
    const { caughtUp, missedNearOption, rankings } = lookOf(
      [
        optionOf('AquilaFavonia', 1005, { team: {} }),
        optionOf('SkywardBlade', below(0.9)),
        optionOf('PrimordialJadeCutter', below(0.6)),
      ],
      { AquilaFavonia: 977, SkywardBlade: 1020 },
      { lost: ['SkywardBlade'] }
    )
    expect(await missedNearOption()).toBeUndefined()
    const { weapons } = rankings.Bennett!
    // (one that lost on its own play before is not taken again, whatever it promises)
    expect(weapons.map((o) => [o.weapon.key, o.total])).toEqual([
      ['SkywardBlade', 1020],
      ['MistsplitterReforged', 1000],
      ['PrimordialJadeCutter', below(0.6)],
      ['AquilaFavonia', 977],
    ])
    expect(weapons.at(-1)!.team).toBeUndefined()
    expect(weapons.at(-1)!.rolls).toEqual({ atk_: 3 })
    expect(caughtUp).toHaveLength(2)
  })

  it('tells of an option that leaves someone short of Energy as it plays', async () => {
    const { missedNearOption, rankings } = lookOf(
      [
        optionOf('AquilaFavonia', below(0.1)),
        optionOf('SkywardBlade', below(0.9)),
      ],
      { AquilaFavonia: 1100, SkywardBlade: 991 },
      { short: ['AquilaFavonia'] }
    )
    expect(await missedNearOption()).toBeUndefined()
    const { weapons } = rankings.Bennett!
    expect(weapons.map((o) => [o.weapon.key, o.unmet])).toEqual([
      ['MistsplitterReforged', false],
      ['SkywardBlade', false],
      ['AquilaFavonia', true],
    ])
  })

  it('plays only the nearest, of those the builds may take', async () => {
    const many: WeaponKey[] = [
      'AquilaFavonia',
      'SkywardBlade',
      'PrimordialJadeCutter',
      'FreedomSworn',
      'HaranGeppakuFutsu',
      'SummitShaper',
      'KeyOfKhajNisut',
      'LightOfFoliarIncision',
      'UrakuMisugiri',
    ]
    const real = Object.fromEntries(many.map((key) => [key, 900]))
    const near = many.map((key, i) => optionOf(key, below((i + 1) / 10)))
    const { missedNearOption, played } = lookOf(near, real)
    expect(await missedNearOption()).toBeUndefined()
    expect(played).toEqual(many.slice(0, NEAR_OPTIONS))

    const none = lookOf(
      [
        optionOf('AquilaFavonia', below(1.1)),
        optionOf('SkywardBlade', below(0.1), { unmet: true }),
        optionOf('PrimordialJadeCutter', below(0.1), { compare: true }),
        optionOf('FreedomSworn', below(0.1), { takenFrom: 'Furina' }),
        optionOf('TheFlute', below(0.1)),
      ],
      real
    )
    expect(await none.missedNearOption()).toBeUndefined()
    expect(none.played).toEqual([])
  })
})

describe('ranked options that change the rotation alike', () => {
  const ALIKE: WeaponKey[] = [
    'AquilaFavonia',
    'SkywardBlade',
    'PrimordialJadeCutter',
  ]
  const HP = Object.fromEntries(ALIKE.map((key) => [key, 'hp']))

  it('count as the best of them does on its own play', async () => {
    const totals = [985, 982, 975]
    const { caughtUp, missedNearOption, played, rankings } = lookOf(
      ALIKE.map((key, i) => optionOf(key, totals[i])),
      { AquilaFavonia: 985 * 0.98, SkywardBlade: 1, PrimordialJadeCutter: 1 },
      { kinds: HP }
    )
    expect(await missedNearOption()).toBeUndefined()
    expect(played).toEqual(['AquilaFavonia'])
    const { weapons } = rankings.Bennett!
    for (const [i, key] of ALIKE.entries())
      expect(weapons.find((o) => o.weapon.key === key)!.total, key).toBeCloseTo(
        totals[i] * 0.98,
        9
      )
    expect(caughtUp).toHaveLength(2)
  })

  it('are played themselves where that brings them near the best', async () => {
    const { missedNearOption, played } = lookOf(
      ALIKE.map((key, i) => optionOf(key, [985, 984, 960][i])),
      { AquilaFavonia: 1004, SkywardBlade: 1007, PrimordialJadeCutter: 1 },
      { kinds: HP }
    )
    expect(await missedNearOption()).toMatchObject({
      build: { weapon: { key: 'SkywardBlade' } },
    })
    expect(played).toEqual(['AquilaFavonia', 'SkywardBlade'])
  })

  it('wait for the full search, and for one that is near enough', async () => {
    const far = 1000 * (1 - NEAR_KIND) - 1
    const { missedNearOption, played } = lookOf(
      [optionOf('AquilaFavonia', far), optionOf('SkywardBlade', far - 1)],
      { AquilaFavonia: 1100, SkywardBlade: 1100 },
      { kinds: HP }
    )
    expect(await missedNearOption()).toBeUndefined()
    expect(played).toEqual([])

    const early = lookOf(
      [optionOf('AquilaFavonia', far + 2)],
      { AquilaFavonia: 1100 },
      { kinds: HP, settling: true }
    )
    expect(await early.missedNearOption()).toBeUndefined()
    expect(early.played).toEqual([])
  })

  it('are played further behind where one play tells about many', async () => {
    const many: WeaponKey[] = [
      ...ALIKE,
      'FreedomSworn',
      'HaranGeppakuFutsu',
      'SummitShaper',
      'KeyOfKhajNisut',
    ].slice(0, NEAR_ALIKE + 1) as WeaponKey[]
    const total = 1000 * (1 - NEAR_ALIKE_KIND) + 1
    const { missedNearOption, played, rankings } = lookOf(
      many.map((key, i) => optionOf(key, total - i)),
      Object.fromEntries(many.map((key) => [key, total * 1.01])),
      { kinds: Object.fromEntries(many.map((key) => [key, 'hp'])) }
    )
    expect(await missedNearOption()).toBeUndefined()
    expect(played).toEqual([many[0]])
    expect(rankings.Bennett!.weapons.at(-1)!.total).toBeCloseTo(
      (total - many.length + 1) * 1.01,
      9
    )
  })

  it('are played one kind after another, the best first', async () => {
    const many = (
      [
        'AquilaFavonia',
        'SkywardBlade',
        'PrimordialJadeCutter',
        'FreedomSworn',
        'HaranGeppakuFutsu',
        'SummitShaper',
        'KeyOfKhajNisut',
        'LightOfFoliarIncision',
        'UrakuMisugiri',
        'WolfFang',
        'TheFlute',
        'TheBlackSword',
      ] satisfies WeaponKey[]
    ).slice(0, NEAR_KINDS + 1)
    const { missedNearOption, played } = lookOf(
      many.map((key, i) => optionOf(key, 990 - i / 2)),
      Object.fromEntries(many.map((key) => [key, 900])),
      { kinds: Object.fromEntries(many.map((key) => [key, key])) }
    )
    expect(await missedNearOption()).toBeUndefined()
    expect(played).toEqual(many.slice(0, NEAR_KINDS))
  })
})

describe('a better team that a look found', () => {
  const found = (key: WeaponKey) => ({
    ck: 'Bennett' as const,
    build: buildOf(key),
    gain: 0.02,
  })
  it('is taken for what it does as the rotation plays with it', async () => {
    const { onOwnPlay, played, toStay } = lookOf([], {
      AquilaFavonia: 990,
      SkywardBlade: 1010,
    })
    expect(await onOwnPlay(found('AquilaFavonia'))).toBeUndefined()
    const real = await onOwnPlay(found('SkywardBlade'))
    expect(real).toMatchObject({
      ck: 'Bennett',
      build: { weapon: { key: 'SkywardBlade' }, rolls: { atk_: 3 } },
      team: {},
    })
    expect(real!.gain).toBeCloseTo(0.01, 9)
    // (one that its own play would tell nothing new of)
    const known = found('PrimordialJadeCutter')
    expect(await onOwnPlay(known)).toBe(known)
    expect(played).toEqual(['AquilaFavonia', 'SkywardBlade'])
    expect(toStay).toEqual(played.map((key) => ({ Bennett: buildOf(key) })))
  })
})
