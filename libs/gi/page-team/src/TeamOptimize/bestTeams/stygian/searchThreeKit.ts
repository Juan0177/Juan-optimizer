// juanlab: three teams for Stygian Onslaught, made-up worlds of teams and times for the tests of the search
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import { stygianBosses } from '@genshin-optimizer/engine/fight'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { vi } from 'vitest'
import type { candidateTeams } from '../candidates'
import type { RunArgs } from '../testRuns'
import { membersOf, mocked, resultOf } from '../testRuns'
import { libraryOf, testDatabase, testNames } from '../testTeams'
import type { MainRolls } from '../usefulRolls'
import type { FindThreeTeamsArgs, findThreeTeams } from './searchThree'
import { teamId } from './sharing'
import type { rowSeconds } from './teamFight'

/**
 * The first two cannot be frozen, the Lightkeeper can. (Not the season's Glacial Wolf: not every team
 * can beat it, `canBeat`)
 */
export const BOSSES: StygianBoss[] = [1014061, 1012063, 1004062].map(
  (id) => stygianBosses.find((b) => b.id === id)!
)
/** The boss with its main phase alone */
export const oneRes = (boss: StygianBoss): StygianBoss => ({
  ...boss,
  phases: boss.phases.filter((p) => p.key === boss.main),
})
export type Times = (number | undefined)[]

/** A team that can be found, the main first, with its seconds against the three bosses */
export interface WorldTeam {
  members: CharacterKey[]
  seconds: Times
  /** A full run's, when not the same */
  full?: Times
  /** Against the enemy that can be frozen, when not the same */
  frozen?: Times
}
export const team = (
  members: string,
  seconds: Times,
  over: Partial<WorldTeam> = {}
): WorldTeam => ({
  members: members.split(' ') as CharacterKey[],
  seconds,
  ...over,
})
export const idOf = (members: readonly CharacterKey[]) =>
  teamId(members[0]!, members)
export const text = (members: CharacterKey[]) =>
  [...members.slice(1).map((k) => `${k} E Q`), `${members[0]} E Q N1`].join(
    ' -> '
  )

export const MAINS: CharacterKey[] = ['HuTao', 'RaidenShogun', 'Neuvillette']
/** Three that go together, the best of each main */
export const APART = [
  team('HuTao Yelan Zhongli Thoma', [80, 90, 100]),
  team('RaidenShogun Bennett Xiangling Sucrose', [90, 80, 100]),
  team('Neuvillette Furina Nahida Fischl', [100, 90, 80]),
]

/** A search in a world of these teams alone, each main's in the order of their scores */
export function searching(
  world: WorldTeam[],
  over: Partial<FindThreeTeamsArgs> = {},
  database: ArtCharDatabase = testDatabase().database
) {
  const byId = new Map(world.map((t) => [idOf(t.members), t]))
  const choose = vi.fn((async ({ main, pool, limit }) => ({
    candidates: world
      .filter(
        ({ members: [first, ...others] }) =>
          first === main && others.every((k) => pool.includes(k))
      )
      .slice(0, limit)
      .map(({ members }) => ({
        members,
        score: 1000 - world.indexOf(byId.get(idOf(members))!),
        rotation: { kind: 'library', text: text(members), opener: '' },
      })),
    possible: 0,
    ready: 0,
    noRotation: 0,
    conflicts: 0,
    notTried: 0,
  })) as typeof candidateTeams)
  const run = mocked(async (a) => resultOf(a, 50000))
  const secondsOf = vi.fn((async ({ row, bosses, setting, hpBonuses }) => {
    const { seconds, full, frozen } = byId.get(idOf(row.members))!
    return bosses.map((b) => {
      const { freezeImmune } = hpBonuses ? b : setting.enemy!
      const times = (hpBonuses && full) || (!freezeImmune && frozen) || seconds
      return times[BOSSES.findIndex((x) => x.id === b.id)]
    })
  }) as typeof rowSeconds)
  const args = {
    database,
    mains: MAINS,
    pool: [...new Set(world.flatMap((t) => t.members))],
    bosses: BOSSES,
    difficulty: 'dire',
    roll: { kind: 'standard', key: 'good' },
    library: libraryOf(),
    ...testNames(),
    choose,
    run,
    secondsOf,
    now: () => 0,
    ...over,
  } satisfies FindThreeTeamsArgs
  return { args, choose, run, secondsOf, database }
}

/** A run as a line: its stage and its members, the main first */
export const lineOf = (a: RunArgs) =>
  `${a.skipRankings ? 'short' : 'full'} ${membersOf(a).join(' ')}`
export const linesOf = (run: ReturnType<typeof mocked>) =>
  run.mock.calls.map(([a]) => lineOf(a))
export const fullsOf = (run: ReturnType<typeof mocked>) =>
  run.mock.calls.flatMap(([a]) => (a.skipRankings ? [] : [a]))
export const shortsOf = (run: ReturnType<typeof mocked>) =>
  run.mock.calls.flatMap(([a]) => (a.skipRankings ? [a] : []))
export const teamsOf = (out: Awaited<ReturnType<typeof findThreeTeams>>) =>
  out.rows.map((r) => r.row?.members.join(' '))
export const mainRolls = (rolls: number) =>
  ({ rolls, useful: [] }) as unknown as MainRolls
/** A clock that only runs of these seconds move */
export function slowRuns(run: ReturnType<typeof mocked>, seconds: number) {
  let ms = 0
  return {
    now: () => ms,
    run: mocked(async (a) => {
      ms += seconds * 1000
      return run(a)
    }),
  }
}

/** Characters owned with no build: their starting weapon is all they have */
export function own(database: ArtCharDatabase, ...keys: CharacterKey[]) {
  for (const k of keys) database.chars.getWithInitWeapon(k)
}
export const spare = (database: ArtCharDatabase, key: WeaponKey) =>
  database.weapons.new({
    key,
    level: 90,
    ascension: 6,
    refinement: 1,
    location: '',
    lock: false,
  })
