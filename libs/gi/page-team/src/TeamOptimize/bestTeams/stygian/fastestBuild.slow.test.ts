// juanlab: three teams for Stygian Onslaught, the fastest build of a real full run, and that time once saved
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
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { afterAll, expect, it, vi } from 'vitest'
import { searchSnapshot } from '../candidateTeam'
import type { Candidate } from '../teamRunner'
import { createTeamRunner } from '../teamRunner'
import { testDatabase, testNames } from '../testTeams'
import { rowSeconds } from './teamFight'
import { createTeamRuns } from './teamRuns'
import { gap, IMMUNE, releaseRuns, shownSeconds } from './testFights'

afterAll(releaseRuns)

interface Gear {
  weapon: WeaponKey
  set: ArtifactSetKey
  mains: [MainStatKey, MainStatKey, MainStatKey]
  constellation: number
  /** Next to CRIT and Energy Recharge */
  substat: 'hp_' | 'atk_'
}
const REAL: Partial<Record<CharacterKey, Gear>> = {
  Furina: {
    weapon: 'FavoniusSword',
    set: 'GoldenTroupe',
    mains: ['hp_', 'hp_', 'critRate_'],
    constellation: 0,
    substat: 'hp_',
  },
  Bennett: {
    weapon: 'SapwoodBlade',
    set: 'NoblesseOblige',
    mains: ['enerRech_', 'hp_', 'heal_'],
    constellation: 6,
    substat: 'hp_',
  },
  Xiangling: {
    weapon: 'TheCatch',
    set: 'EmblemOfSeveredFate',
    mains: ['enerRech_', 'pyro_dmg_', 'critRate_'],
    constellation: 6,
    substat: 'atk_',
  },
}
const full = { level: 90, ascension: 6 } as const

/** Chasca owned with no build, and two bows for her */
function userDatabase() {
  const { database } = testDatabase()
  const weapon = (key: WeaponKey, location: CharacterKey | '') =>
    database.weapons.new({
      ...full,
      key,
      refinement: 5,
      location: location && charKeyToLocCharKey(location),
      lock: false,
    })
  for (const [key, gear] of Object.entries(REAL) as [CharacterKey, Gear][]) {
    const { set, mains, constellation, substat } = gear
    const talent = { auto: 9, skill: 9, burst: 9 }
    database.chars.set(key, { ...full, key, talent, constellation })
    weapon(gear.weapon, key)
    const main: MainStatKey[] = ['hp', 'atk', ...mains]
    const substats: { key: SubstatKey; value: number }[] = [
      { key: 'critRate_', value: 7.4 },
      { key: 'critDMG_', value: 17.9 },
      { key: substat, value: 11.1 },
      { key: 'enerRech_', value: 11.7 },
    ]
    allArtifactSlotKeys.forEach((slotKey, i) => {
      database.arts.new({
        setKey: set,
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey: main[i]!,
        location: charKeyToLocCharKey(key),
        lock: false,
        substats: substats.filter((s) => s.key !== main[i]),
      })
    })
  }
  database.chars.getWithInitWeapon('Chasca')
  weapon('SacrificialBow', '')
  return { database, taken: new Set([weapon('FavoniusWarbow', '')]) }
}

const CHASCA: Candidate = {
  members: ['Chasca', 'Furina', 'Bennett', 'Xiangling'],
  score: 1,
  rotation: {
    kind: 'library',
    text: 'Furina E D N1 Q -> Bennett Q E -> Xiangling Q E D -> Chasca E CA CA CA CA Q?/CA[bullets=4] -> Bennett E -> Xiangling swap W55f -> Furina',
    opener: '',
  },
}

it('the Shellspinner, with 80 to 130% RES for most of the fight: the set that lowers it', async () => {
  const { database, taken } = userDatabase()
  const snapshot = searchSnapshot(database, '', false)
  const secondsOf = vi.fn(rowSeconds)
  const [shellspinner] = IMMUNE
  const runs = createTeamRuns({
    runner: createTeamRunner({
      run: optimizeTeamKqm,
      isCancelled: () => false,
      isOpen: () => false,
    }),
    secondsOf,
    shared: {
      snapshot,
      work: snapshot.clone() as ArtCharDatabase,
      openTeamId: '',
      kqmTab: false,
      ...testNames(),
    },
    standards: new Map([['Chasca', kqmStandardOf('good')]]),
    worn: [],
    bosses: [shellspinner!],
    difficulty: 'fearless',
    isCancelled: () => false,
    elapsed: () => performance.now() / 1000,
    isEnd: () => false,
  })
  const run = (await runs.full(CHASCA, 0, taken))!
  const { weapon, sets } = run.row.result.builds.Chasca!
  expect(weapon.key).toBe('SacrificialBow')
  expect(sets).toEqual({ ViridescentVenerer: 4 })
  expect(run.seconds).toBeLessThan(350)
  // (the run itself chose another set, which does a little more damage)
  const [ran] = secondsOf.mock.calls[0]!
  expect(ran.row.result.builds.Chasca!.sets).not.toEqual(sets)
  expect(ran.row.total).toBeGreaterThan(run.row.total)
  const [without] = await secondsOf.mock.results[0]!.value
  expect(without! / run.seconds!).toBeGreaterThan(1.2)
  // (and Team optimize shows it for the team once saved)
  const { shown } = await shownSeconds(database, run.row, shellspinner!)
  expect(gap(run.seconds, shown)).toBeLessThan(0.005)
}, 120_000)
