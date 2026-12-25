// juanlab: find the best teams, tests of the candidate teams
import { templateProblems } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allCharacterKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { candidateTeams } from './candidates'
import type { RotationCheck } from './rotationFor'
import { loadRotationLibrary } from './rotationLibrary'
import {
  entry,
  libraryOf,
  libraryTeam,
  stored,
  TEXT,
  testDatabase,
  testNames,
} from './testTeams'

/** Teams whose real builds are taken to share a piece (only broken data makes one here) */
const sharing = vi.hoisted(() => ({ with: [] as string[] }))
vi.mock('./memberSource', async (original) => {
  const real = await original<typeof import('./memberSource')>()
  return {
    ...real,
    teamSources: (...args: Parameters<typeof real.teamSources>) =>
      args[1].some((k) => sharing.with.includes(k))
        ? undefined
        : real.teamSources(...args),
  }
})
afterEach(() => {
  sharing.with = []
})

const { database, team } = testDatabase()
const base = {
  database,
  openTeamId: team(['HuTao']),
  main: 'HuTao' as CharacterKey,
  library: libraryOf(entry(libraryTeam, TEXT)),
  names: testNames(),
  locked: [] as CharacterKey[],
  limit: 40,
}
const eightWithBothTravelers: CharacterKey[] = [
  'Yelan',
  'Xingqiu',
  'Zhongli',
  'Layla',
  'Bennett',
  'Fischl',
  'TravelerAnemo',
  'TravelerGeo',
]
/** The first `n` characters of the library's teams for the main, then of the game */
const poolOf = (n: number) =>
  [
    ...new Set([
      ...eightWithBothTravelers.slice(0, 6),
      ...allCharacterKeys.filter(
        (k) => k !== 'HuTao' && charKeyToLocCharKey(k) !== 'Traveler'
      ),
    ]),
  ].slice(0, n)
const clean: RotationCheck = (t) => ({
  problems: [],
  seconds: 20,
  fieldFrames: Object.fromEntries(t.members.map((k) => [k, 60])),
})

describe('candidateTeams', () => {
  it('lists every trio with the locked ones, one Traveler at most, the main first', async () => {
    const out = await candidateTeams({
      ...base,
      pool: eightWithBothTravelers,
      locked: ['Xingqiu'],
    })
    // 8 companions, Xingqiu locked: C(7,2) = 21, minus the pair of Travelers
    expect(out.possible).toBe(20)
    expect(out.candidates.length).toBeGreaterThan(0)
    for (const { members } of out.candidates) {
      expect(members[0]).toBe('HuTao')
      expect(new Set(members).size).toBe(4)
      expect(members).toContain('Xingqiu')
      expect(
        members.filter((k) => k.startsWith('Traveler')).length
      ).toBeLessThan(2)
    }
    expect(out.notTried).toBe(0)
    expect(out.candidates.length + out.noRotation).toBe(20)
  })

  it('leaves out the other Travelers of a Traveler main, and the main itself', async () => {
    const args = { ...base, main: 'TravelerAnemo' as CharacterKey, library: {} }
    const pool = [...eightWithBothTravelers, 'TravelerAnemo' as const]
    expect(await candidateTeams({ ...args, pool })).toMatchObject({
      possible: 20, // C(6,3)
    })
    const locked: CharacterKey[] = ['TravelerGeo']
    expect(await candidateTeams({ ...args, pool, locked })).toMatchObject({
      possible: 0,
    })
  })

  it('only the teams that suit, when asked', async () => {
    const out = await candidateTeams({
      ...base,
      pool: eightWithBothTravelers,
      suits: ([main, ...others]) =>
        main === 'HuTao' && others.includes('Layla'),
    })
    // (C(7,2) = 21, minus the pair of Travelers)
    expect(out.possible).toBe(20)
    expect(out.candidates.length).toBeGreaterThan(0)
    for (const { members } of out.candidates) expect(members).toContain('Layla')
  })

  it('fewer than three companions gives nothing', async () => {
    expect(
      await candidateTeams({ ...base, pool: ['Yelan', 'Xingqiu'] })
    ).toMatchObject({ candidates: [], possible: 0 })
  })

  it('a main with nothing to adapt from: every team counted without a rotation', async () => {
    const out = await candidateTeams({
      ...base,
      library: {},
      main: 'Dori',
      pool: poolOf(8),
    })
    expect(out).toMatchObject({
      candidates: [],
      possible: 56,
      noRotation: 56,
      notTried: 0,
    })
  })

  it('counts the teams whose real builds share a piece', async () => {
    sharing.with = ['Layla']
    const out = await candidateTeams({
      ...base,
      check: clean,
      pool: ['Yelan', 'Xingqiu', 'Zhongli', 'Layla'],
    })
    expect(out).toMatchObject({ possible: 4, conflicts: 3, ready: 1 })
    expect(out.candidates.map((c) => c.members)).toEqual([libraryTeam])
  })

  it('plays each member at its real constellation, KQM’s for one not owned or saved at C0', async () => {
    const own = testDatabase()
    own.database.chars.getWithInitWeapon('Xingqiu')
    own.database.chars.set('Xingqiu', { constellation: 3 })
    const check = vi.fn(clean)
    await candidateTeams({
      ...base,
      database: own.database,
      openTeamId: own.team(['HuTao']),
      check,
      pool: ['Xingqiu', 'Yelan', 'Bennett'],
    })
    expect(check.mock.calls[0]![0].checked!.constellations).toEqual({
      HuTao: 1,
      Xingqiu: 3,
      Yelan: 0,
      Bennett: 6,
    })
  })

  it('a team whose own rotation is refused drops among the adapted ones', async () => {
    const library = libraryOf(
      entry(libraryTeam, TEXT.replace('Yelan E', 'Yelan E E'), {
        constellations: { Yelan: 1 },
        dps: 90000,
      }),
      entry(
        ['HuTao', 'Yelan', 'Xingqiu', 'Albedo'],
        TEXT.replace('Zhongli hE', 'Albedo E').replace('Zhongli', 'Albedo')
      )
    )
    const out = await candidateTeams({
      ...base,
      library,
      pool: ['Yelan', 'Xingqiu', 'Zhongli', 'Albedo'],
    })
    expect(out.ready).toBe(1)
    expect(out.candidates[0]!.members).toContain('Albedo')
    const adapted = out.candidates.find((c) =>
      libraryTeam.every((k) => c.members.includes(k))
    )!
    expect(adapted.rotation.kind).toBe('adapted')
    expect(adapted.score).toBeLessThan(1000)
  })

  it('and waits there for the better ones, left out when they fill the places', async () => {
    const refused = `${TEXT} `
    const out = await candidateTeams({
      ...base,
      limit: 1,
      library: libraryOf(
        entry(['HuTao', 'Kaeya', 'Layla', 'Zhongli'], refused, {
          constellations: { HuTao: 6 },
          dps: 10,
        }),
        entry(['HuTao', 'Yelan', 'Xingqiu', 'Albedo'], TEXT, { dps: 90000 })
      ),
      check: (t) =>
        t.text === refused ? { ...clean(t), problems: ['no'] } : clean(t),
      pool: ['Kaeya', 'Layla', 'Zhongli', 'Yelan', 'Xingqiu'],
    })
    expect(out.candidates).toHaveLength(1)
    expect(out.candidates[0]!.members).toEqual(
      expect.arrayContaining(['Yelan', 'Xingqiu'])
    )
    expect(out).toMatchObject({ possible: 10, ready: 0, notTried: 9 })
  })

  it('a rotation written above the members’ constellations counts for less', async () => {
    // (Yelan is in the built-in team too: a companion that recurs, 100)
    const others: CharacterKey[] = ['HuTao', 'Bennett', 'Fischl', 'Layla']
    const score = async (constellations: object) => {
      const out = await candidateTeams({
        ...base,
        check: clean,
        library: libraryOf(
          entry(libraryTeam, TEXT, { constellations, dps: 50000 }),
          entry(others, TEXT, { dps: 100000 })
        ),
        pool: libraryTeam.slice(1),
      })
      return out.candidates[0]!.score
    }
    expect(await score({})).toBeCloseTo(1000 + 200 + 100 / 3 + 50, 6)
    expect(await score({ HuTao: 6 })).toBeCloseTo(1000 + 160 + 100 / 3 + 50, 6)
  })

  it('the DPS is measured against the best entry at or below the constellations', async () => {
    const whale: CharacterKey[] = ['HuTao', 'Bennett', 'Fischl', 'Layla']
    const top: CharacterKey[] = ['HuTao', 'Kaeya', 'Diona', 'Albedo']
    const scores = async (...entries: ReturnType<typeof entry>[]) => {
      const out = await candidateTeams({
        ...base,
        check: clean,
        library: libraryOf(...entries),
        pool: [...libraryTeam, ...whale, ...top].filter((k) => k !== 'HuTao'),
      })
      return (team: CharacterKey[]) =>
        out.candidates.find((c) => team.every((k) => c.members.includes(k)))!
          .score
    }
    const at6 = { constellations: { HuTao: 6 } }
    const all = await scores(
      entry(whale, TEXT, { dps: 500000, ...at6 }),
      entry(top, TEXT, { dps: 100000 }),
      entry(libraryTeam, TEXT, { dps: 80000 })
    )
    // (no two of the whale's share an element; Kaeya and Diona do)
    expect(all(libraryTeam)).toBeCloseTo(1000 + 320 + 100 / 3 + 50, 6)
    expect(all(top)).toBeCloseTo(1000 + 400 + 50, 6)
    expect(all(whale)).toBeCloseTo(1000 + 400 + 50, 6)
    // no entry at them: the best of all
    const above = await scores(
      entry(whale, TEXT, { dps: 500000, ...at6 }),
      entry(libraryTeam, TEXT, { dps: 250000, ...at6 })
    )
    expect(above(libraryTeam)).toBeCloseTo(1000 + 160 + 100 / 3 + 50, 6)
    expect(above(whale)).toBeCloseTo(1000 + 320 + 50, 6)
  })

  it('counts each team once: played, or not tried', async () => {
    const seen = new Set<string>()
    const out = await candidateTeams({
      ...base,
      // (all above the constellations: every team tried is played)
      library: libraryOf(
        entry(libraryTeam, TEXT, { constellations: { HuTao: 6 } }),
        entry(['HuTao', 'Kaeya', 'Layla', 'Zhongli'], TEXT, {
          constellations: { HuTao: 6 },
        })
      ),
      check: (t) => {
        seen.add([...t.members].sort().join())
        const refused = t.members.includes('Layla')
        return { ...clean(t), problems: refused ? ['no'] : [] }
      },
      pool: [
        'Yelan',
        'Xingqiu',
        'Zhongli',
        'Layla',
        'Kaeya',
        'Bennett',
        'Diona',
      ],
      limit: 12,
    })
    expect(out.possible).toBe(35)
    expect(out.candidates).toHaveLength(12)
    expect(out.noRotation).toBeGreaterThan(0)
    expect(out.candidates.length + out.noRotation).toBe(seen.size)
    expect(out.notTried).toBe(35 - seen.size)
  })
})

describe('candidateTeams with the whole library', () => {
  it('keeps places for adapted teams, counts what it leaves out, writes nothing', async () => {
    const library = await loadRotationLibrary()
    const before = stored(database)
    const check = vi.fn(templateProblems)
    const out = await candidateTeams({
      ...base,
      library,
      check,
      pool: poolOf(30),
    })
    expect(out.candidates).toHaveLength(40)
    const adapted = out.candidates.filter((c) => c.rotation.kind === 'adapted')
    expect(adapted.length).toBeGreaterThanOrEqual(8)
    expect(out.ready).toBe(40 - adapted.length)
    expect(out.ready + out.noRotation).toBeLessThanOrEqual(out.possible)
    expect(out.possible).toBe(4060) // C(30,3)
    expect(out.notTried).toBeGreaterThan(0)
    const scores = out.candidates.map((c) => c.score)
    expect(scores).toEqual([...scores].sort((a, b) => b - a))
    expect(check.mock.calls.length).toBeLessThanOrEqual(40 * 15)
    expect(stored(database)).toBe(before)
  })

  it('keeps at least 4 places for adapted teams when the ready ones would fill them all', async () => {
    const library = await loadRotationLibrary()
    const pool = allCharacterKeys
    const out = await candidateTeams({
      ...base,
      library,
      check: clean,
      pool,
      limit: 10,
    })
    expect(out.candidates).toHaveLength(10)
    expect(out.ready).toBe(6)
    // (none to adapt: the ready ones take every place)
    const ready = await candidateTeams({
      ...base,
      check: clean,
      library: libraryOf(
        ...['Zhongli', 'Albedo', 'Layla', 'Kaeya'].map((k) =>
          entry(['HuTao', 'Yelan', 'Xingqiu', k as CharacterKey], TEXT)
        )
      ),
      pool: ['Yelan', 'Xingqiu', 'Zhongli', 'Albedo', 'Layla', 'Kaeya'],
      locked: ['Yelan', 'Xingqiu'],
      limit: 4,
    })
    expect(ready).toMatchObject({ possible: 4, ready: 4, notTried: 0 })
  })

  it('the open team with its written rotation always has a place, first tried', async () => {
    const library = await loadRotationLibrary()
    const written: CharacterKey[] = ['HuTao', 'Barbara', 'Qiqi', 'Dori']
    const openTeamId = team(written, 'Barbara E -> Qiqi E -> Dori E -> HuTao E')
    const args = {
      ...base,
      library,
      openTeamId,
      check: clean,
      pool: allCharacterKeys,
    }
    const isOpen = (c: { members: CharacterKey[] }) =>
      written.every((k) => c.members.includes(k))
    const out = await candidateTeams(args)
    expect(out.candidates).toHaveLength(40)
    expect(out.candidates.find(isOpen)?.rotation.kind).toBe('written')
    const one = await candidateTeams({ ...args, limit: 1 })
    expect(one.candidates.map(isOpen)).toEqual([true])
    // (not one of the possible teams)
    const without = await candidateTeams({ ...args, locked: ['Yelan'] })
    expect(without.candidates.some(isOpen)).toBe(false)
  })

  it('stops playing rotations when none is clean', async () => {
    const library = await loadRotationLibrary()
    const check = vi.fn(() => ({
      problems: ['no'],
      seconds: 0,
      fieldFrames: {},
    }))
    const out = await candidateTeams({
      ...base,
      library,
      check,
      pool: poolOf(60),
    })
    // (a team started is finished: a few more at most)
    expect(check.mock.calls.length).toBeLessThan(40 * 15 + 10)
    expect(check.mock.calls.length).toBeGreaterThanOrEqual(40 * 15)
    expect(out.notTried).toBeGreaterThan(0)
  })
})

describe('candidateTeams while the page is in use', () => {
  const reason = new Error('stopped by the user')

  it('an aborted signal rejects with its reason, nothing played', async () => {
    const check = vi.fn(clean)
    await expect(
      candidateTeams({
        ...base,
        check,
        pool: poolOf(8),
        signal: AbortSignal.abort(reason),
      })
    ).rejects.toBe(reason)
    expect(check).not.toHaveBeenCalled()
  })

  it('a cancel from a page event stops it between two rotations of a team', async () => {
    const library = await loadRotationLibrary()
    const stop = new AbortController()
    let calls = 0
    const check: RotationCheck = () => {
      // (the event waits for the search to let the page run)
      if (!calls++) setTimeout(() => stop.abort(reason))
      const until = performance.now() + 30
      while (performance.now() < until);
      return { problems: ['no'], seconds: 0, fieldFrames: {} }
    }
    await expect(
      candidateTeams({
        ...base,
        library,
        check,
        pool: poolOf(30),
        signal: stop.signal,
      })
    ).rejects.toBe(reason)
    expect(calls).toBeLessThanOrEqual(4)
  })

  it('lets the page run while it lists the teams of every character', async () => {
    const library = await loadRotationLibrary()
    const stop = new AbortController()
    const check = vi.fn(clean)
    setTimeout(() => stop.abort(reason))
    await expect(
      candidateTeams({
        ...base,
        library,
        check,
        pool: allCharacterKeys,
        signal: stop.signal,
      })
    ).rejects.toBe(reason)
    expect(check).not.toHaveBeenCalled()
  })

  it('gives the same teams however long each step takes', async () => {
    const library = await loadRotationLibrary()
    const args = { ...base, library, pool: poolOf(14), limit: 6 }
    const slow: RotationCheck = (t) => {
      const until = performance.now() + 35
      while (performance.now() < until);
      return templateProblems(t)
    }
    const fast = await candidateTeams({ ...args, check: templateProblems })
    expect(fast.candidates).toHaveLength(6)
    expect(await candidateTeams({ ...args, check: slow })).toEqual(fast)
  })
})
