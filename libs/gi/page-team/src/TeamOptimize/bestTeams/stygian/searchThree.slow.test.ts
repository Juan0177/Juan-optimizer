// juanlab: three teams for Stygian Onslaught, a whole search with the real runs
import { optimizeTeamKqm } from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  ArtifactSetKey,
  CharacterKey,
  MainStatKey,
  SubstatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { expect, it } from 'vitest'
import { candidateTeams } from '../candidates'
import { loadRotationLibrary } from '../rotationLibrary'
import { stored, testDatabase, testNames } from '../testTeams'
import type { Scored } from './nextTeam'
import { guessTeam, placesOf, slopeOf } from './nextTeam'
import type { FindThreeTeamsArgs } from './searchThree'
import { findThreeTeams } from './searchThree'
import { seasonShown } from './season'
import { teamId, timedTeam } from './sharing'
import { rowSeconds } from './teamFight'

/** What the search's clock takes a run to last (seconds), so that a busy machine changes nothing */
const LASTS = { estimate: 7, full: 25 }
/**
 * That clock leaves time for some 35 short runs, 55 when a boss is still without a team after the full
 * ones, and 12 full ones are the most: past it, it never ends
 */
const RUNS_MAX = 70

type Mains = [MainStatKey, MainStatKey, MainStatKey]
const BUILDS: [CharacterKey, WeaponKey, ArtifactSetKey, Mains][] = [
  [
    'HuTao',
    'StaffOfHoma',
    'CrimsonWitchOfFlames',
    ['hp_', 'pyro_dmg_', 'critRate_'],
  ],
  [
    'Yelan',
    'FavoniusWarbow',
    'EmblemOfSeveredFate',
    ['enerRech_', 'hydro_dmg_', 'critRate_'],
  ],
  [
    'Xingqiu',
    'SacrificialSword',
    'NoblesseOblige',
    ['enerRech_', 'hydro_dmg_', 'critRate_'],
  ],
  ['Zhongli', 'BlackTassel', 'TenacityOfTheMillelith', ['hp_', 'hp_', 'hp_']],
  [
    'RaidenShogun',
    'TheCatch',
    'EmblemOfSeveredFate',
    ['enerRech_', 'electro_dmg_', 'critRate_'],
  ],
  ['Bennett', 'FavoniusSword', 'NoblesseOblige', ['enerRech_', 'hp_', 'heal_']],
  [
    'Xiangling',
    'FavoniusLance',
    'EmblemOfSeveredFate',
    ['enerRech_', 'pyro_dmg_', 'critRate_'],
  ],
  [
    'KaedeharaKazuha',
    'IronSting',
    'ViridescentVenerer',
    ['eleMas', 'eleMas', 'eleMas'],
  ],
  [
    'Neuvillette',
    'PrototypeAmber',
    'MarechausseeHunter',
    ['hp_', 'hydro_dmg_', 'critDMG_'],
  ],
  [
    'Furina',
    'FleuveCendreFerryman',
    'GoldenTroupe',
    ['enerRech_', 'hp_', 'critRate_'],
  ],
  [
    'Nahida',
    'SacrificialFragments',
    'DeepwoodMemories',
    ['eleMas', 'dendro_dmg_', 'critRate_'],
  ],
  [
    'Fischl',
    'TheStringless',
    'GoldenTroupe',
    ['atk_', 'electro_dmg_', 'critRate_'],
  ],
]
const SUBSTATS: { key: SubstatKey; value: number }[] = [
  { key: 'critDMG_', value: 21 },
  { key: 'enerRech_', value: 11.7 },
  { key: 'atk_', value: 9.9 },
  { key: 'critRate_', value: 3.9 },
]

function wear(
  database: ArtCharDatabase,
  [key, weapon, set, mains]: (typeof BUILDS)[number]
) {
  const location = charKeyToLocCharKey(key)
  database.chars.set(key, {
    key,
    level: 90,
    ascension: 6,
    talent: { auto: 9, skill: 9, burst: 9 },
    constellation: 0,
  })
  database.weapons.new({
    key: weapon,
    level: 90,
    ascension: 6,
    refinement: 1,
    location,
    lock: false,
  })
  const main: MainStatKey[] = ['hp', 'atk', ...mains]
  allArtifactSlotKeys.forEach((slotKey, i) => {
    database.arts.new({
      setKey: set,
      slotKey,
      level: 20,
      rarity: 5,
      mainStatKey: main[i]!,
      location,
      lock: false,
      substats: SUBSTATS.filter((s) => s.key !== main[i]),
    })
  })
}

/**
 * What a search calls, timed; and each estimate's times beside those `nextTeam` guesses for that
 * team, from what the search knew before it
 */
function measuring() {
  const spent = { choosing: 0, estimating: 0, timing: 0, full: 0 }
  const calls = { ...spent }
  const timed = async <T>(of: keyof typeof spent, make: () => Promise<T>) => {
    const from = performance.now()
    try {
      return await make()
    } finally {
      spent[of] += (performance.now() - from) / 1000
      calls[of]++
    }
  }
  type Known = Scored & { guess?: (number | undefined)[] }
  const known = new Map<string, Known & { tried: number }>()
  /** In the order they were tried */
  const triedOnes = () =>
    [...known.values()].filter((k) => k.tried).sort((a, b) => a.tried - b.tried)
  const over: Partial<FindThreeTeamsArgs> = {
    choose: async (args) => {
      const found = await timed('choosing', () => candidateTeams(args))
      for (const { members, score } of found.candidates) {
        const id = teamId(members[0]!, members)
        if (known.has(id)) continue
        const row = { members, gear: {}, erShort: [] }
        const team = timedTeam(row as never, [], [], false)
        known.set(id, { team, score, tried: 0 })
      }
      return found
    },
    run: (args) =>
      timed(args.skipRankings ? 'estimating' : 'full', () =>
        optimizeTeamKqm(args)
      ),
    secondsOf: async (args) => {
      const seconds = await timed('timing', () => rowSeconds(args))
      if (args.hpBonuses) return seconds
      const { members } = args.row
      const of = known.get(teamId(members[0]!, members))!
      if (!of.tried) {
        const tried = triedOnes()
        const waiting = [...known.values()].flatMap(({ tried, team, score }) =>
          tried ? [] : [{ ...team, score }]
        )
        const places = placesOf(tried, waiting)
        const slope = slopeOf(tried, places)
        of.guess = guessTeam(
          { ...of.team, score: of.score },
          tried,
          places,
          slope
        ).seconds
        of.tried = tried.length + 1
      }
      const times = [...of.team.seconds]
      args.bosses.forEach((b, i) => {
        times[bossesOf.findIndex((x) => x.id === b.id)] = seconds[i]
      })
      of.team = { ...of.team, seconds: times }
      return seconds
    },
  }
  const text = (seconds: readonly (number | undefined)[]) =>
    [0, 1, 2].map((i) => seconds[i]?.toFixed(0) ?? '-').join(' ')
  const table = (total: number) =>
    [
      `total ${total.toFixed(1)} s`,
      ...(Object.keys(spent) as (keyof typeof spent)[]).map(
        (k) => `${k} ${spent[k].toFixed(1)} s in ${calls[k]}`
      ),
      ...triedOnes().map(
        ({ team, guess = [], score }) =>
          `${team.id} (${score.toFixed(0)}): guessed ${text(guess)}, measured ${text(team.seconds)}`
      ),
    ].join('\n')
  return { over, table }
}
const bossesOf = seasonShown('2026-12-24')!.bosses

it('three settled teams that share nothing, from real runs', async () => {
  const { database } = testDatabase()
  for (const build of BUILDS) wear(database, build)
  const spare: CharacterKey[] = ['Sucrose', 'Diona']
  for (const k of spare) database.chars.getWithInitWeapon(k)
  const before = stored(database)
  const { over, table } = measuring()
  let clock = 0
  let runs = 0
  const from = performance.now()
  const out = await findThreeTeams({
    database,
    mains: ['HuTao', 'RaidenShogun', 'Neuvillette'],
    pool: [...BUILDS.map(([k]) => k), ...spare],
    bosses: bossesOf,
    difficulty: 'fearless',
    roll: { kind: 'main' },
    library: await loadRotationLibrary(),
    ...testNames(),
    ...over,
    run: async (args) => {
      runs++
      const result = await over.run!(args)
      clock += (args.skipRankings ? LASTS.estimate : LASTS.full) * 1000
      return result
    },
    now: () => clock,
    isCancelled: () => runs > RUNS_MAX,
  })
  const seconds = (performance.now() - from) / 1000
  if (process.env['SHOW_RUNS'])
    console.log(
      [
        table(seconds),
        ...out.rows.map(
          (r) =>
            `${r.boss.id} ${r.row?.members.join(' ')} ${r.seconds?.toFixed(1)}`
        ),
        `tried ${out.tried}, beaten ${out.beaten}, total ${out.total}, budgetCut ${out.budgetCut}`,
      ].join('\n')
    )
  expect(out.interrupted).toBe(false)
  expect(out.rows.map((r) => r.boss.id)).toEqual([1014061, 1012063, 1009061])
  expect(out.rows.map((r) => [r.settled, r.row?.stage])).toEqual(
    Array(3).fill([true, 'full'])
  )
  for (const r of out.rows) expect(r.seconds).toBeGreaterThan(0)
  const characters = out.rows.flatMap((r) =>
    r.row!.members.map(charKeyToLocCharKey)
  )
  expect(new Set(characters).size).toBe(12)
  const held = out.rows.flatMap((r) => [
    ...r.copies,
    ...Object.values(r.row!.gear).flatMap((g) => [
      g.weaponId,
      ...g.artifactIds,
    ]),
  ])
  // (at least ten of the twelve are on real builds)
  expect(held.length).toBeGreaterThanOrEqual(60)
  expect(new Set(held).size).toBe(held.length)
  expect(stored(database)).toBe(before)
}, 600_000)
