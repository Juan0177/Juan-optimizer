// juanlab: find the best teams, KQM runs with a given result for the tests
import type {
  KqmBuild,
  KqmResult,
  optimizeTeamKqm,
} from '@genshin-optimizer/engine/optimizers/kqm'
import { kqmWeapons } from '@genshin-optimizer/engine/optimizers/kqm'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type {
  CharacterKey,
  SubstatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import type { KqmPiece, KqmStandard } from '@genshin-optimizer/gi/solver'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { vi } from 'vitest'
import type { candidateTeams } from './candidates'
import type { FindBestTeamsArgs } from './search'
import { entry, libraryOf, testDatabase, testNames } from './testTeams'

export type RunArgs = Parameters<typeof optimizeTeamKqm>[0]

export const RUN_SECONDS = 20

/** Five pieces of a set with these wanted rolls, a line of each per piece while they last */
export function layoutOf(rolls: [SubstatKey, number][]): KqmPiece[] {
  const pieces: KqmPiece[] = allArtifactSlotKeys.map(() => ({
    lines: [],
    ups: {},
    random: {},
  }))
  for (const [key, count] of rolls)
    for (let i = 0; i < count; i++) {
      const piece = pieces[i % 5]!
      if (!piece.lines.includes(key)) piece.lines.push(key)
      else piece.ups[key] = (piece.ups[key] ?? 0) + 1
    }
  return pieces
}

/** A TC build holding 14 HP rolls and 14 of Energy Recharge; an estimate's, 12 and 16 */
export const tcBuild = (args: RunArgs, key: CharacterKey): KqmBuild => {
  const [weapon] = kqmWeapons(key, args.teamOpt.kqm)
  const hp = args.skipRankings ? 12 : 14
  return {
    weapon: weapon!,
    sets: { TenacityOfTheMillelith: 4 },
    mains: { sands: 'hp_', goblet: 'hp_', circlet: 'hp_' },
    rolls: { hp_: hp, enerRech_: 28 - hp },
    standard: args.teamOpt.kqm!.standard as KqmStandard,
    layout: layoutOf([
      ['hp_', hp],
      ['enerRech_', 28 - hp],
    ]),
  }
}

export const membersOf = (args: RunArgs) =>
  teamOptMembers(args.database, args.teamId).map((m) => m.characterKey)

/** An estimate with TC members reads this much of its full run, unless given */
export const ESTIMATE_READS = 0.975
type ByStage<T> = { estimate: T; full: T }

/**
 * A run's result as KQM gives it: this DPS, a hit of Zhongli's Burst played. A number is the full
 * run's; a team of real builds scores the same in both stages
 */
export function resultOf(
  args: RunArgs,
  figure: number | ByStage<number>,
  shorts: CharacterKey[] | ByStage<CharacterKey[]> = []
): KqmResult {
  const members = membersOf(args)
  const optimized = members.filter((k) => !args.own?.includes(k))
  const stage = args.skipRankings && optimized.length ? 'estimate' : 'full'
  const dps =
    typeof figure === 'number'
      ? figure * (stage === 'estimate' ? ESTIMATE_READS : 1)
      : figure[stage]
  const short = Array.isArray(shorts) ? shorts : shorts[stage]
  return {
    builds: Object.fromEntries(optimized.map((k) => [k, tcBuild(args, k)])),
    constellations: {},
    energyRecharge: Object.fromEntries(
      members.map((k) => [k, { target: 100, minimum: 100, value: 260 }])
    ),
    after: {
      total: dps * RUN_SECONDS,
      members: {},
      attacks: {},
      unmet: Object.fromEntries(short.map((k) => [k, [0]])),
    },
    rankings: {},
    assumed: {},
    optimized,
    own: [...(args.own ?? [])],
    rounds: 1,
    played: {
      attacks: Object.fromEntries(
        members
          .filter((k) => k === 'Zhongli')
          .map((k) => [
            k,
            [{ path: ['burst', 'dmg'], hits: 1, hitMode: 'avgHit' }],
          ])
      ),
      rotationTime: RUN_SECONDS,
      exactTime: RUN_SECONDS,
    },
  } as KqmResult
}

export const companions = (args: RunArgs, main: CharacterKey = 'HuTao') =>
  membersOf(args)
    .filter((k) => k !== main)
    .sort()
    .join()

export type Run = (args: RunArgs) => Promise<KqmResult | undefined>
export const mocked = (run: Run) => vi.fn(run as typeof optimizeTeamKqm)

const weaponOf: Partial<Record<CharacterKey, WeaponKey>> = {
  HuTao: 'StaffOfHoma',
  Yelan: 'FavoniusWarbow',
  Xingqiu: 'SacrificialSword',
  Layla: 'FavoniusSword',
  Bennett: 'FavoniusSword',
  Furina: 'FavoniusSword',
  Zhongli: 'FavoniusLance',
}

export function built(database: ArtCharDatabase, key: CharacterKey) {
  database.chars.getWithInitWeapon(key)
  const location = charKeyToLocCharKey(key)
  database.weapons.new({
    key: weaponOf[key]!,
    level: 90,
    ascension: 6,
    refinement: 1,
    location,
    lock: false,
  })
  for (const slotKey of allArtifactSlotKeys)
    database.arts.new({
      setKey: 'GladiatorsFinale',
      slotKey,
      level: 20,
      rarity: 5,
      mainStatKey:
        slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : 'atk_',
      location,
      lock: false,
      substats: [{ key: 'critRate_', value: 3.5 }],
    })
}

export const text = (main: CharacterKey, others: CharacterKey[]) =>
  [...others.map((k) => `${k} E Q`), `${main} E 8[N2 CA] 3[N5]`].join(' -> ')

export const trio = (...keys: CharacterKey[]) => keys.sort().join()
export const A = trio('Xingqiu', 'Yelan', 'Zhongli')
export const B = trio('Xingqiu', 'Yelan', 'Bennett')
export const C = trio('Xingqiu', 'Zhongli', 'Bennett')
export const SHORT = trio('Yelan', 'Zhongli', 'Bennett')
export const DPS: Record<string, number> = { [A]: 900, [B]: 800, [C]: 700 }

/** Every trio of the pool with a rotation, a clock of its own and a run by the table */
export function choosing(
  teams: CharacterKey[][],
  over: Partial<Awaited<ReturnType<typeof candidateTeams>>> = {}
): typeof candidateTeams {
  return async () => ({
    candidates: teams.map((members, i) => ({
      members,
      score: 1000 - i,
      rotation: {
        kind: 'library',
        text: text(members[0]!, members.slice(1)),
        opener: '',
      },
    })),
    possible: teams.length,
    ready: teams.length,
    noRotation: 0,
    conflicts: 0,
    notTried: 0,
    ...over,
  })
}

/** The table's DPS; the fourth team the best of all, but short of Energy Recharge */
export const byTable = () =>
  mocked(async (a) => {
    const team = companions(a)
    return team === SHORT
      ? resultOf(a, 5000, ['Zhongli'])
      : resultOf(a, DPS[team]!)
  })

export const companionsOf = (members: CharacterKey[]) =>
  trio(...members.slice(1))

/** Hu Tao, Yelan, Xingqiu and Bennett on real builds, Zhongli on none, and Hu Tao's search */
export function searchCase() {
  const { database, team } = testDatabase()
  for (const k of ['HuTao', 'Yelan', 'Xingqiu', 'Bennett'] as const)
    built(database, k)
  const four: CharacterKey[] = ['Yelan', 'Xingqiu', 'Zhongli', 'Bennett']
  const teams = four.map((out) => four.filter((k) => k !== out))
  const args: Omit<FindBestTeamsArgs, 'run'> = {
    database,
    openTeamId: team(['HuTao', 'Diona']),
    kqmTab: true,
    main: 'HuTao',
    pool: four,
    locked: [],
    standard: kqmStandardOf({ rolls: 28 }),
    rollKey: 'custom:28',
    library: libraryOf(
      ...teams.map((t) => entry(['HuTao', ...t], text('HuTao', t)))
    ),
    ...testNames(),
  }
  return { database, args }
}
