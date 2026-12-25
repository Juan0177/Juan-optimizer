import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { optionOrder } from '../kqmArtifacts'
import { createKqmRunNearOptions } from '../kqmRunNearOptions'
import { NEAR_OPTIONS, NEAR_SHARE } from '../kqmSearchSizes'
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
    lost = [],
    short = [],
    team,
  }: { lost?: WeaponKey[]; short?: WeaponKey[]; team?: Team } = {}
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
      rankings,
      ownPlays: {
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
