import { SandboxStorage } from '@genshin-optimizer/common/database'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import { rotationWords } from '@genshin-optimizer/engine/sim'
import { parseFrameData, parseTiming } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import type { RotationScore } from '../rotationCandidate'
import { automaticOpener } from '../rotationFirst'
import type { PlayedAtSwaps } from '../rotationPlayed'
import { playedAtSwaps } from '../rotationPlayed'
import type { RotationPlay } from '../rotationSearchPool'
import { kqmRotationSearchSetup } from '../rotationSearchPool'
import { rotationScorer } from '../rotationSearchScore'
import type { SetupSearch } from '../rotationSetup'
import { isSetUpApart, setupsFor } from '../rotationSetup'

const members = (['Arlecchino', 'Chevreuse', 'Fischl'] as CharacterKey[]).map(
  (characterKey) => ({ characterKey, name: characterKey })
)
const start = { counted: false, zeroEnergy: false }
const text =
  'Chevreuse hE Q -> Fischl E Q -> Arlecchino 3[N3 CA] E -> Chevreuse'
const played = (dps: number, more: Partial<RotationScore> = {}) => ({
  dps,
  time: 20,
  er: {},
  warnings: [],
  ...more,
})

/** The first setup a fight is better for, its pace with builds for it `built` */
async function setupOf(
  search: SetupSearch & { base: PlayedAtSwaps },
  built = (_setup: string, pace: number) => pace
) {
  for await (const { opener, play, pace, isWorth } of setupsFor(search))
    if (isWorth(built(opener?.text ?? '', pace))) return { opener, best: play }
  return { opener: search.opener, best: search.base.play }
}

/** Searches with a made-up player: what the rotation comes to with a setup, `begins` its first ones */
async function setUp(
  score: (setup: string, begins: boolean, play: RotationPlay) => RotationScore,
  {
    text: own = text,
    opener,
    built,
    ...options
  }: Partial<SetupSearch> & {
    built?: (setup: string, pace: number) => number
  } = {}
) {
  const plays: RotationPlay[] = []
  const player = {
    play: async (play: RotationPlay) => {
      plays.push(play)
      return score(play.opener?.text ?? '', !!play.rotations, play)
    },
  }
  const base = (await playedAtSwaps(player, { text: own, opener }))!
  plays.length = 0
  const search = {
    members,
    main: 'Arlecchino',
    start,
    fightSeconds: 90,
  } as const
  const found = await setupOf(
    { ...search, text: own, opener, base, player, ...options },
    built
  )
  return { ...found, plays }
}
const has = (setup: string, key: string) =>
  rotationWords(setup, members).some((s) => s.characterKey === key)

describe('what is set up before a rotation at its pace', () => {
  it('is only looked for where the DPS has nothing of how a fight begins', () => {
    expect(isSetUpApart(start)).toBe(true)
    expect(isSetUpApart({ ...start, counted: true })).toBe(false)
    expect(isSetUpApart({ ...start, zeroEnergy: true })).toBe(false)
    expect(isSetUpApart({ ...start, fromStart: true })).toBe(false)
  })

  it('is the Skill the first time round is without, though the pace is the same', async () => {
    const { opener, best } = await setUp((setup, begins) =>
      played(begins && !has(setup, 'Arlecchino') ? 80 : 100)
    )
    expect(opener).toEqual({ text: 'Arlecchino E', counted: false })
    expect(best).toMatchObject({ text, dps: 100, estimate: 100 })
  })

  it('is not looked for where it begins about as it goes on', async () => {
    const { opener, plays } = await setUp((_, begins) =>
      played(begins ? 96 : 100)
    )
    expect(opener).toBeUndefined()
    expect(plays).toHaveLength(1)
  })

  it('is nothing where nothing gains, after one play of each', async () => {
    const { opener, plays } = await setUp((_, begins) =>
      played(begins ? 80 : 100)
    )
    expect(opener).toBeUndefined()
    expect(plays.every((p) => p.rotations)).toBe(true)
    expect(new Set(plays.map((p) => p.opener!.text)).size).toBe(plays.length)
  })

  it('has the time it takes counted against it', async () => {
    const taking = (time: number) =>
      setUp((setup, begins) =>
        played(begins ? (has(setup, 'Arlecchino') ? 93 : 85) : 100, {
          time: begins && setup ? (40 + time) / 3 : 20,
        })
      )
    expect((await taking(1)).opener?.text).toBe('Arlecchino E')
    expect((await taking(20)).opener).toBeUndefined()
    const { plays } = await taking(1)
    for (const { opener, rotations } of plays)
      if (rotations) {
        expect(!!opener!.counted).toBe(!!opener!.text)
        expect(rotations).toBe(opener!.text ? 3 : 2)
      }
  })

  it('lowers the pace only for much more at the beginning, and never warns of more', async () => {
    const begins = (setup: string) => (has(setup, 'Arlecchino') ? 100 : 70)
    const withPace = (pace: number) =>
      setUp((setup, first) =>
        played(first ? begins(setup) : has(setup, 'Arlecchino') ? pace : 100)
      )
    expect((await withPace(99.2)).opener?.text).toBe('Arlecchino E')
    expect((await withPace(97.5)).opener).toBeUndefined()
    const warned = await setUp((setup, first) =>
      played(first ? begins(setup) : 100, {
        warnings: has(setup, 'Arlecchino') ? ['Not ready'] : [],
      })
    )
    expect(warned.opener).toBeUndefined()
  })

  it('goes by what builds found for it come to, as far as those may be better', async () => {
    const withPace = async (pace: number, real: number) => {
      const asked: string[] = []
      const { opener } = await setUp(
        (setup, begins) =>
          played(
            has(setup, 'Arlecchino') ? (begins ? 100 : pace) : begins ? 70 : 100
          ),
        {
          built: (setup) => {
            asked.push(setup)
            return real
          },
        }
      )
      return { opener: opener?.text, asked: asked[0] }
    }
    const arlecchino = 'Arlecchino E'
    expect(await withPace(97, 1)).toEqual({
      opener: arlecchino,
      asked: arlecchino,
    })
    expect(await withPace(100, 0.98)).toEqual({
      opener: undefined,
      asked: arlecchino,
    })
    expect(await withPace(80, 1)).toEqual({})
  })

  it('has others to come where the first is none with its builds', async () => {
    const begun = (setup: string) =>
      has(setup, 'Arlecchino') ? 95 : has(setup, 'Chevreuse') ? 90 : 70
    const { opener } = await setUp(
      (setup, begins) => played(begins ? begun(setup) : 100),
      { built: (setup) => (setup === 'Arlecchino E' ? 0.9 : 1) }
    )
    expect(opener).toBeDefined()
    expect(opener!.text).not.toBe('Arlecchino E')
  })

  it('…also where many alike look better and lower the pace too much', async () => {
    const end = 'Chevreuse hE Q'
    const { opener } = await setUp(
      (setup, begins) =>
        played(
          setup.endsWith(end)
            ? begins
              ? 95
              : 96
            : begins && setup !== 'Fischl E'
              ? 70
              : 90 + (begins ? 0 : 10)
        ),
      { text: `Fischl E Q -> Arlecchino 3[N3 CA] E -> ${end} -> Fischl` }
    )
    expect(opener?.text).toBe('Fischl E')
  })

  it('goes with the Skill the rotation always needs before it, in the better order', async () => {
    const without = text.replace('Fischl E Q', 'Fischl N1 Q')
    for (const first of ['Arlecchino', 'Fischl']) {
      const { opener } = await setUp(
        (setup, begins) =>
          played(
            !has(setup, 'Fischl')
              ? 60
              : !begins
                ? 100
                : !has(setup, 'Arlecchino')
                  ? 70
                  : setup.startsWith(first)
                    ? 95
                    : 90
          ),
        { text: without, opener: { text: 'Fischl E' } }
      )
      expect(opener!.text.startsWith(`${first} E -> `)).toBe(true)
      expect(has(opener!.text, 'Arlecchino')).toBe(true)
      expect(has(opener!.text, 'Fischl')).toBe(true)
    }
  })

  it('may be two Skills that gain together', async () => {
    const { opener } = await setUp((setup, begins) => {
      const own = ['Arlecchino', 'Chevreuse'].filter((key) => has(setup, key))
      return played(begins ? 70 + own.length * 12 : 100)
    })
    expect(has(opener!.text, 'Arlecchino')).toBe(true)
    expect(has(opener!.text, 'Chevreuse')).toBe(true)
  })

  it('is what the others do after the main DPS’s turn where it starts with that', async () => {
    const own =
      'Arlecchino E 3[N3 CA] -> Chevreuse hE Q -> Fischl E Q -> Arlecchino'
    const end = 'Chevreuse hE Q -> Fischl E Q'
    const ready = (setup: string) =>
      ['Chevreuse', 'Fischl'].filter((key) => has(setup, key)).length
    const score = (setup: string, begins: boolean) =>
      played(begins ? 60 + ready(setup) * 10 + (setup === end ? 15 : 0) : 100)
    const { opener } = await setUp(score, { text: own })
    expect(opener).toEqual({ text: end, counted: false })
    const marked = await setUp(
      (setup, begins) =>
        played(
          begins
            ? 50 +
                (has(setup, 'Arlecchino') ? 20 : 0) +
                (setup.endsWith(end) ? 25 : 0)
            : 100
        ),
      {
        text: 'Arlecchino 3[N3 CA] E -> Chevreuse hE Q -> Fischl E Q -> Arlecchino',
      }
    )
    expect(marked.opener?.text).toBe(`Arlecchino E -> ${end}`)
  })

  it('…after the Skill that turn ends with, though neither gains without the other', async () => {
    const own =
      'Arlecchino 3[N3 CA] E -> Chevreuse hE Q -> Fischl E Q -> Arlecchino'
    const end = 'Chevreuse hE Q -> Fischl E Q'
    const both = `Arlecchino E -> ${end}`
    const { opener } = await setUp(
      (setup, begins) =>
        played(begins ? (setup === both ? 95 : setup ? 65 : 75) : 100),
      { text: own }
    )
    expect(opener).toEqual({ text: both, counted: false })
    const without = await setUp(
      (setup, begins) =>
        played(
          !has(setup, 'Fischl')
            ? 60
            : begins
              ? setup === 'Arlecchino E -> Fischl E -> Chevreuse hE Q'
                ? 95
                : 70
              : 100
        ),
      {
        text: 'Fischl Q -> Arlecchino 3[N3 CA] E -> Chevreuse hE Q -> Fischl',
        opener: { text: 'Fischl E' },
      }
    )
    expect(without.opener?.text).toBe(
      'Arlecchino E -> Fischl E -> Chevreuse hE Q'
    )
  })

  it('is none that only wins at the tab’s own swap time', async () => {
    const { opener } = await setUp((setup, begins, { swapOffset }) =>
      played(begins && !setup && !swapOffset ? 80 : 100)
    )
    expect(opener).toBeUndefined()
  })

  it('has to be worth learning', async () => {
    const gains = (more: number) =>
      setUp((setup, begins) =>
        played(begins ? (has(setup, 'Arlecchino') ? 90 + more : 90) : 100)
      )
    expect((await gains(3)).opener).toBeUndefined()
    expect((await gains(8)).opener?.text).toBe('Arlecchino E')
  })

  it('is tried as another rotation has it too', async () => {
    const like = 'Fischl N1 E'
    const score = (setup: string, begins: boolean) =>
      played(begins && setup !== like ? 80 : 100)
    expect((await setUp(score)).opener).toBeUndefined()
    const { opener } = await setUp(score, { like: [like] })
    expect(opener?.text).toBe(like)
  })

  it('looked for at length may be one only the pace gains by', async () => {
    const score = (setup: string, begins: boolean) =>
      played(!begins && has(setup, 'Arlecchino') ? 105 : 100)
    expect((await setUp(score)).opener).toBeUndefined()
    const { opener } = await setUp(score, { thorough: true })
    expect(opener?.text).toBe('Arlecchino E')
  })
})

/** The simulator's plays of a team with plain builds */
function realPlayer(team: [CharacterKey, WeaponKey][]) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const keys = team.map(([key]) => key)
  for (const key of keys)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 10, skill: 10, burst: 10 },
      constellation: 0,
    })
  const teamId = database.teams.new({
    loadoutData: keys.map((key) => ({
      teamCharId: database.teamChars.new(key),
    })) as LoadoutDatum[],
  })
  const build = (key: WeaponKey): KqmBuild => ({
    weapon: { key, refinement: 1 },
    sets: {},
    mains: { sands: 'atk_', goblet: 'atk_', circlet: 'critRate_' },
    rolls: { critRate_: 6, critDMG_: 6, atk_: 4, enerRech_: 4 },
  })
  const names = keys.map((characterKey) => ({
    characterKey,
    name: characterKey,
  }))
  const score = rotationScorer(
    database,
    kqmRotationSearchSetup(
      database,
      teamId,
      'F',
      names,
      {
        ...initTeamOpt(),
        kqm: {
          talents: 10,
          refinement4: 5,
          refinement5: 1,
          energySource: 'calculator',
          energyCalculator: defaultEnergyCalculator(keys, 20),
        },
      },
      {
        builds: Object.fromEntries(team.map(([k, w]) => [k, build(w)])),
        constellations: {},
      },
      {
        opener: '',
        timing: parseTiming(null),
        frameData: parseFrameData(null),
      }
    )
  )
  const play = async ({ text, ...options }: RotationPlay) =>
    score(text, options)
  return { names, player: { play } }
}

it('Arlecchino has their Bond of Life the first time round where the loop ends with their Skill', async () => {
  const { names, player } = realPlayer([
    ['Arlecchino', 'WhiteTassel'],
    ['Chevreuse', 'FavoniusLance'],
    ['Fischl', 'TheStringless'],
    ['Beidou', 'FavoniusGreatsword'],
  ])
  const text =
    'Chevreuse hE Q?/N1 -> Beidou E Q -> Fischl N1 Q? -> Arlecchino 5[N3 CA] N1 CA N2 E -> Chevreuse'
  const opener = automaticOpener(rotationWords(text, names), start)
  expect(opener?.text).toBe('Fischl E')
  const base = (await playedAtSwaps(player, { text, opener }))!
  const { opener: found, best } = await setupOf({
    text,
    members: names,
    main: 'Arlecchino',
    start,
    opener,
    base,
    player,
    fightSeconds: 90,
  })
  const visits = rotationWords(found!.text, names)
  expect(visits.map((s) => `${s.name} ${s.words}`).sort()).toEqual([
    'Arlecchino E',
    'Fischl E',
  ])
  expect(best.estimate).toBeGreaterThan(base.play.estimate * 0.999)
  const first = async (own: string) =>
    (await player.play({ text, opener: { text: own }, rotations: 1 }))!.dps
  expect(await first(found!.text)).toBeGreaterThan(
    (await first(opener!.text)) * 1.2
  )
})

it('Arlecchino has that and the others’ turns behind it where the loop starts with their attacks', async () => {
  const { names, player } = realPlayer([
    ['Arlecchino', 'WhiteTassel'],
    ['Chevreuse', 'FavoniusLance'],
    ['Fischl', 'TheStringless'],
    ['Beidou', 'FavoniusGreatsword'],
  ])
  const text =
    'Arlecchino 5[N3 CA] N1 CA N2 E -> Beidou E Q? -> Chevreuse hE Q?/N1 -> Fischl N1 E N1 Q -> Arlecchino'
  const base = (await playedAtSwaps(player, { text }))!
  const { opener, best } = await setupOf({
    text,
    members: names,
    main: 'Arlecchino',
    start,
    base,
    player,
    fightSeconds: 90,
  })
  expect(opener?.text).toMatch(/^Arlecchino E -> Beidou .* -> Fischl /)
  expect(best.estimate).toBeGreaterThan(base.play.estimate * 0.999)
  const first = async (own: string) =>
    (await player.play({ text, opener: { text: own }, rotations: 1 }))!.dps
  expect(await first(opener!.text)).toBeGreaterThan((await first('')) * 1.5)
})

it('Varesa comes to the first turn with the others’ behind it where the loop starts with that', async () => {
  const { names, player } = realPlayer([
    ['Varesa', 'BlackcliffAgate'],
    ['Chevreuse', 'FavoniusLance'],
    ['Iansan', 'FavoniusLance'],
    ['Bennett', 'FavoniusSword'],
  ])
  const text =
    'Varesa E 2[N3 E CA P] Q -> Chevreuse hE Q -> Iansan E Q -> Bennett E Q -> Varesa'
  const base = (await playedAtSwaps(player, { text }))!
  const { opener, best } = await setupOf({
    text,
    members: names,
    main: 'Varesa',
    start,
    base,
    player,
    fightSeconds: 90,
  })
  expect(opener?.text).toMatch(/Chevreuse hE Q -> Iansan E Q -> Bennett E Q$/)
  expect(best.estimate).toBeGreaterThan(base.play.estimate * 0.98)
  const first = async (own: string) =>
    (await player.play({ text, opener: { text: own }, rotations: 1 }))!.dps
  expect(await first(opener!.text)).toBeGreaterThan((await first('')) * 1.2)
})
