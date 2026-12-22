/**
 * Everyone's artifacts chosen at once (`createWholeTeam`, `createTogetherStarts`): against the
 * team's own calculation, and against every way to share out small inventories.
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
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
  LoadoutDatum,
  OptConfig,
  StatFilters,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { beforeEach, describe, expect, it } from 'vitest'
import { teamOptRotationForRun } from '../runTeam'
import { optimizeTeam } from '../solve'
import { clearTeamOptSolveMemo } from '../solveMemo'
import { TeamOptCancelled } from '../solveTypes'
import { createTeamSetup } from '../teamSetup'
import type { TeamState } from '../teamState'
import { createTogetherStarts } from '../teamTogether'
import type { Team } from '../wholeTeam'
import { createWholeTeam } from '../wholeTeam'
import { localSolve } from './teamOptCertificate'

const weapons = {
  Flins: 'PrimordialJadeWingedSpear',
  Ineffa: 'FavoniusLance',
  Sucrose: 'SacrificialFragments',
} as const
const members: CharacterKey[] = ['Flins', 'Ineffa', 'Sucrose']
const sets: ArtifactSetKey[] = [
  'NoblesseOblige',
  'ViridescentVenerer',
  'GildedDreams',
]
const mains: Partial<Record<string, MainStatKey[]>> = {
  sands: ['atk_', 'eleMas', 'enerRech_'],
  goblet: ['electro_dmg_', 'atk_', 'eleMas'],
  circlet: ['critRate_', 'critDMG_', 'eleMas'],
}

/** A repeatable generator of numbers from 0 to 1 */
function numbers(seed: number) {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

/** Three members who wear every piece of a small inventory, `spare` more in each slot */
function team(
  seed: number,
  {
    spare = 0,
    settings = {},
    configs = {},
  }: {
    spare?: number
    settings?: Partial<TeamOpt>
    configs?: Partial<Record<CharacterKey, Partial<OptConfig>>>
  } = {}
) {
  const next = numbers(seed * 7919)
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
  for (const slotKey of allArtifactSlotKeys)
    for (let i = 0; i < members.length + spare; i++) {
      const mainStatKey = pick(mains[slotKey] ?? artSlotMainKeys[slotKey])
      database.arts.new({
        setKey: pick(sets),
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey,
        location: members[i] ? charKeyToLocCharKey(members[i]) : '',
        lock: false,
        substats: [...allSubstatKeys]
          .filter((key) => key !== mainStatKey)
          .sort(() => next() - 0.5)
          .slice(0, 4)
          .map((key) => ({
            key,
            value: key.endsWith('_') ? 4 + 12 * next() : 20 + 30 * next(),
          })),
      })
    }
  const teamCharIds = members.map((key) => database.teamChars.new(key))
  for (const [i, key] of members.entries())
    database.optConfigs.set(
      database.teamChars.get(teamCharIds[i])!.optConfigId,
      { ...configs[key] }
    )
  const teamId = database.teams.new({
    loadoutData: teamCharIds.map((teamCharId) => ({
      teamCharId,
    })) as LoadoutDatum[],
  })
  const teamOpt: TeamOpt = {
    ...initTeamOpt(),
    levelLow: 0,
    useOtherChars: true,
    ...settings,
  }
  const played = teamOptRotationForRun(database, {
    teamId,
    gender: 'F',
    teamOpt,
    rotation: {
      names: members.map((characterKey) => ({
        characterKey,
        name: characterKey,
      })),
      text: 'Ineffa E Q -> Sucrose E -> Flins E N3 N3 Q N3 -> Ineffa',
      opener: '',
      timing: { rotations: 1, edits: {} },
      frameData: {},
    },
  })!
  const request = {
    database,
    teamId,
    gender: 'F' as const,
    teamOpt: { ...teamOpt, attacks: played.base.attacks },
    solve: localSolve,
    skipRankings: true,
  }
  const setup = createTeamSetup({ ...request, maxRounds: 4 })!
  const whole = createWholeTeam(setup, setup.state, request.teamOpt)!
  return { database, request, setup, whole }
}

const filter = (key: string, value: number): StatFilters => ({
  [JSON.stringify(['basic', key])]: [{ value, disabled: false }],
})
const near = (a: number, b: number) =>
  expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(b)))
const orders = (list: number[]): number[][] =>
  list.length < 2
    ? [list]
    : list.flatMap((i, at) =>
        orders(list.filter((_, j) => j !== at)).map((rest) => [i, ...rest])
      )
type Whole = ReturnType<typeof team>['whole']
/** Every way to share out the pieces of a team with none to spare */
function* everyTeam({ own, from }: Whole): Generator<Team> {
  const bySlot = allArtifactSlotKeys.map((_, slot) =>
    orders(from.map((build) => build[slot]))
  )
  const pick = bySlot.map(() => 0)
  while (true) {
    yield own.map((_, m) => bySlot.map((ways, slot) => ways[pick[slot]][m]))
    let slot = 0
    while (slot < pick.length && ++pick[slot] === bySlot[slot].length)
      pick[slot++] = 0
    if (slot === pick.length) return
  }
}
const bestOf = (whole: Whole) => {
  let best = Number.NEGATIVE_INFINITY
  for (const each of everyTeam(whole)) {
    const { value, miss } = whole.scoreOf(each)
    if (!miss && value > best) best = value
  }
  return best
}
const totalOf = async (
  request: ReturnType<typeof team>['request'],
  more: Partial<Parameters<typeof optimizeTeam>[0]> = {}
) => {
  clearTeamOptSolveMemo()
  return (await optimizeTeam({ ...request, ...more }))!.after.total
}

beforeEach(() => clearTeamOptSolveMemo())

describe('the whole team as one function of its pieces', () => {
  it('scores any choice of them as the team’s own calculation does', () => {
    const { setup, whole } = team(1, {
      configs: { Ineffa: { statFilters: filter('enerRech_', 160) } },
    })
    const { own, pieces, scoreOf } = whole
    let met = 0
    let i = 0
    for (const each of everyTeam(whole)) {
      if (i++ % 311) continue
      const state: TeamState = {
        ...setup.state,
        builds: Object.fromEntries(
          own.map(({ characterKey }, m) => [
            characterKey,
            Object.fromEntries(
              each[m].map((at) => [pieces[at].slotKey, pieces[at].id])
            ),
          ])
        ),
      }
      const { value, miss } = scoreOf(each)
      const expected = setup.evaluateIn(state)!
      near(value, expected.total)
      expect(miss > 0).toBe(!!expected.unmet.Ineffa?.length)
      if (!miss) met++
    }
    expect(met).toBeGreaterThan(0)
    expect(met).toBeLessThan(i / 311)
  })

  it('climbs to a team no single piece improves, each piece worn once', () => {
    for (const seed of [1, 2, 3]) {
      const { whole } = team(seed, { spare: 2 })
      const { climb, from, own, scoreOf, weigh } = whole
      for (const known of [undefined, weigh(from)]) {
        const found = climb(from, known)
        near(found.value, scoreOf(found.team).value)
        expect(found.value).toBeGreaterThanOrEqual(scoreOf(from).value)
        const worn = found.team.flat()
        expect(new Set(worn).size).toBe(worn.length)
        if (known) continue
        for (const [m, { slots }] of own.entries())
          for (const [slot, list] of slots.entries())
            for (const i of list) {
              const next = found.team.map((build, n) =>
                build.map((was, at) => {
                  if (at !== slot) return was
                  if (n === m) return i
                  return was === i ? found.team[m][slot] : was
                })
              )
              expect(scoreOf(next).value).toBeLessThanOrEqual(
                found.value * (1 + 1e-12)
              )
            }
      }
    }
  })
})

describe('teams found by choosing everyone’s pieces at once', () => {
  it('finds the best team of small inventories, where members taken in turn miss some', async () => {
    let missed = 0
    for (let seed = 1; seed <= 12; seed++) {
      const { request, whole } = team(seed)
      const best = bestOf(whole)
      near(await totalOf(request), best)
      const inTurn = await totalOf(request, { setSwaps: false })
      expect(inTurn).toBeLessThanOrEqual(best * (1 + 1e-9))
      if (inTurn < best * (1 - 1e-6)) missed++
    }
    expect(missed).toBeGreaterThan(0)
  }, 120_000)

  it('gives only teams that keep requirements, set rules and the kept member’s pieces', async () => {
    const configs = {
      Ineffa: { statFilters: filter('enerRech_', 140) },
      Flins: { artSetExclusion: { NoblesseOblige: [2, 4] as (2 | 4)[] } },
    }
    let given = 0
    for (let seed = 1; seed <= 8; seed++) {
      const { request, setup } = team(seed, {
        spare: 3,
        settings: { keep: ['Sucrose'] },
        configs,
      })
      const start = setup.state
      const kept = start.builds.Sucrose
      const before = setup.evaluateIn(start)!
      const starts = await createTogetherStarts(setup, {
        isCancelled: () => false,
        teamOpt: request.teamOpt,
      })(start)
      for (const next of starts) {
        given++
        const now = setup.evaluateIn(next)!
        if (!before.unmet.Ineffa?.length)
          expect(now.unmet.Ineffa ?? []).toEqual([])
        expect(now.total).toBeGreaterThan(before.total * 0.99)
        expect(next.builds.Sucrose).toEqual(kept)
        const ids = Object.values(next.builds).flatMap((b) => Object.values(b!))
        expect(new Set(ids).size).toBe(ids.length)
        expect(setup.keepsSetRules('Flins', setup.artsIn(next, 'Flins'))).toBe(
          true
        )
      }
    }
    expect(given).toBeGreaterThan(0)
  }, 60_000)

  it('stops when the run is cancelled', async () => {
    const { request, setup } = team(1, { spare: 2 })
    let asked = 0
    await expect(
      createTogetherStarts(setup, {
        isCancelled: () => ++asked > 3,
        teamOpt: request.teamOpt,
      })(setup.state)
    ).rejects.toBeInstanceOf(TeamOptCancelled)
    expect(asked).toBe(4)
  })
})
