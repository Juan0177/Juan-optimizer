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
import { vi } from 'vitest'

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

/** A TC build holding 14 HP rolls and 14 of Energy Recharge */
export const tcBuild = (args: RunArgs, key: CharacterKey): KqmBuild => {
  const [weapon] = kqmWeapons(key, args.teamOpt.kqm)
  return {
    weapon: weapon!,
    sets: { TenacityOfTheMillelith: 4 },
    mains: { sands: 'hp_', goblet: 'hp_', circlet: 'hp_' },
    rolls: { hp_: 14, enerRech_: 14 },
    standard: args.teamOpt.kqm!.standard as KqmStandard,
    layout: layoutOf([
      ['hp_', 14],
      ['enerRech_', 14],
    ]),
  }
}

export const membersOf = (args: RunArgs) =>
  teamOptMembers(args.database, args.teamId).map((m) => m.characterKey)

/** A run's result as KQM gives it: this DPS, a hit of Zhongli's Burst and one of the main's played */
export function resultOf(
  args: RunArgs,
  dps: number,
  short: CharacterKey[] = []
): KqmResult {
  const members = membersOf(args)
  const optimized = members.filter((k) => !args.own?.includes(k))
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
