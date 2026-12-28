// juanlab: the three teams of Stygian Onslaught, saved from full runs: each beats its boss as shown
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import {
  appliedStygianPreset,
  enemyFight,
  startsWithoutEnergy,
  stygianBosses,
} from '@genshin-optimizer/engine/fight'
import {
  optimizeTeamKqm,
  releaseKqmBuilders,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  evaluateTeamRotation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import type { RunAttackState } from '@genshin-optimizer/engine/team'
import {
  enemyHpStates,
  parseTiming,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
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
import { kqmStandardOf, releaseKqmWorkers } from '@genshin-optimizer/gi/solver'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { calculatorGameMode } from '../../../Enemy/gameMode'
import {
  fightEvaluations,
  fightTeamOf,
  playedApplications,
} from '../../fightTeam'
import { memberNamesOf } from '../../memberNames'
import { simTeamFor } from '../../rotationReplay'
import { rotationIdOf, writtenRotationOf } from '../../rotationStore'
import type { SearchSetting } from '../candidateTeam'
import { searchSnapshot } from '../candidateTeam'
import { createTeamRunner } from '../teamRunner'
import { stored, TEXT, testDatabase, testNames } from '../testTeams'
import { saveThreeTeams } from './saveThree'
import { bossEnemy, hpOverDps } from './season'
import { copiesOf, timedTeam, unownedOf, wornWeapons } from './sharing'
import { rowSeconds } from './teamFight'
import type { ThreeOutcome, TrioRow } from './types'

const DIFFICULTY = 'fearless'
/** Battle-Hardened Glacial Wolf: its time is only its HP ÷ the team's DPS */
/** Of another season: its time is HP ÷ DPS */
const PLAIN = 1011062

interface Gear {
  weapon: WeaponKey
  set: ArtifactSetKey
  /** Sands, goblet, circlet */
  mains: [MainStatKey, MainStatKey, MainStatKey]
  constellation?: number
}
/** The season's bosses, each with a team; its main and maybe another are on real builds */
const TEAMS: {
  boss: number
  members: CharacterKey[]
  text: string
  real: Partial<Record<CharacterKey, Gear>>
}[] = [
  {
    boss: 1014061,
    members: ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'],
    text: TEXT,
    real: {
      HuTao: {
        weapon: 'StaffOfHoma',
        set: 'CrimsonWitchOfFlames',
        mains: ['hp_', 'pyro_dmg_', 'critRate_'],
      },
      Yelan: {
        weapon: 'FavoniusWarbow',
        set: 'EmblemOfSeveredFate',
        mains: ['enerRech_', 'hydro_dmg_', 'critRate_'],
      },
    },
  },
  {
    boss: 1012063,
    members: [
      'KamisatoAyaka',
      'Shenhe',
      'SangonomiyaKokomi',
      'KaedeharaKazuha',
    ],
    text: 'KaedeharaKazuha E Q -> SangonomiyaKokomi E -> Shenhe E Q -> KamisatoAyaka D E Q N2 CA N2 CA -> KaedeharaKazuha E -> KamisatoAyaka D N2 CA N2 CA',
    real: {
      KamisatoAyaka: {
        weapon: 'MistsplitterReforged',
        set: 'BlizzardStrayer',
        mains: ['atk_', 'cryo_dmg_', 'critDMG_'],
      },
    },
  },
  {
    boss: PLAIN,
    members: ['Diluc', 'Escoffier', 'Citlali', 'Bennett'],
    text: 'Escoffier E -> Bennett E D Q N1 -> Citlali E Q -> Diluc E E N4 E N2 Q -> Bennett E -> Diluc E N1 E N1 E -> Escoffier',
    // (both with a bonus on the enemy's HP)
    real: {
      Diluc: {
        weapon: 'WolfsGravestone',
        set: 'CrimsonWitchOfFlames',
        mains: ['atk_', 'pyro_dmg_', 'critRate_'],
        constellation: 1,
      },
    },
  },
]
/** Owned, on no build: Xingqiu, Kazuha and Bennett all want a sword; Zhongli and Shenhe a polearm */
const OWNED: CharacterKey[] = [
  'Xingqiu',
  'KaedeharaKazuha',
  'Bennett',
  'Zhongli',
  'Shenhe',
]
const LOOSE: WeaponKey[] = [
  'FavoniusSword',
  'FavoniusSword',
  'FavoniusLance',
  'FavoniusLance',
]
const SUBSTATS: { key: SubstatKey; value: number }[] = [
  { key: 'critDMG_', value: 21 },
  { key: 'enerRech_', value: 11.7 },
  { key: 'atk_', value: 9.9 },
  { key: 'critRate_', value: 3.9 },
]

function userDatabase(): ArtCharDatabase {
  const { database } = testDatabase()
  const weapon = (key: WeaponKey, location: CharacterKey | '') =>
    database.weapons.new({
      key,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: location && charKeyToLocCharKey(location),
      lock: false,
    })
  for (const { real } of TEAMS)
    for (const [key, gear] of Object.entries(real) as [CharacterKey, Gear][]) {
      const { set, mains, constellation = 0 } = gear
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 8 },
        constellation,
      })
      weapon(gear.weapon, key)
      const main: MainStatKey[] = ['hp', 'atk', ...mains]
      allArtifactSlotKeys.forEach((slotKey, i) => {
        database.arts.new({
          setKey: set,
          slotKey,
          level: 20,
          rarity: 5,
          mainStatKey: main[i]!,
          location: charKeyToLocCharKey(key),
          lock: false,
          substats: SUBSTATS.filter((s) => s.key !== main[i]),
        })
      })
    }
  for (const key of OWNED) database.chars.getWithInitWeapon(key)
  for (const key of LOOSE) weapon(key, '')
  return database
}

/** The trio as a search settles it: a full run of each against its boss, without the others' weapons */
async function settledTrio(database: ArtCharDatabase): Promise<ThreeOutcome> {
  const snapshot = searchSnapshot(database, '', false)
  const runner = createTeamRunner({
    run: optimizeTeamKqm,
    isCancelled: () => false,
    isOpen: () => false,
  })
  const worn = wornWeapons(
    database,
    TEAMS.map(({ members }) => members[0]!)
  )
  const real = wornWeapons(
    database,
    TEAMS.flatMap(({ members }) => members)
  )
  const rows: TrioRow[] = []
  for (const { boss: id, members, text } of TEAMS) {
    const boss = stygianBosses.find((b) => b.id === id)!
    const taken = new Set([...worn, ...real, ...rows.flatMap((r) => r.copies)])
    const setting: SearchSetting = {
      snapshot,
      work: snapshot.clone() as ArtCharDatabase,
      openTeamId: '',
      kqmTab: false,
      standard: kqmStandardOf({ rolls: 28 }),
      enemy: bossEnemy(boss, DIFFICULTY),
      gameMode: 'stygian',
      taken,
      ...testNames(),
    }
    const made = await runner.calculate(
      setting,
      { members, score: 1, rotation: { kind: 'library', text, opener: '' } },
      'full'
    )
    if (made.kind !== 'row') throw new Error(`No row: ${JSON.stringify(made)}`)
    const { row, team } = made
    const [seconds] = await rowSeconds({
      setting,
      team,
      row,
      bosses: [boss],
      difficulty: DIFFICULTY,
      hpBonuses: true,
    })
    const { copies, missing } = copiesOf(
      team,
      row,
      database.weapons.values,
      taken
    )
    expect(missing).toEqual([])
    const unowned = unownedOf(team, row)
    rows.push({
      boss,
      team: timedTeam(row, [seconds], [true], unowned.length > 0),
      row,
      seconds,
      settled: true,
      copies,
      unowned,
      alternatives: [],
    })
  }
  return {
    rows,
    beaten: 0,
    total: rows.reduce((sum, r) => sum + r.seconds!, 0),
    difficulty: DIFFICULTY,
    worn,
    tried: 3,
    interrupted: false,
    budgetCut: false,
    without: [],
  }
}

/**
 * What Team optimize shows for a team as it is saved: its attacks evaluated on its builds and timed
 * as `useTeamFight` does. `plain`: without the bonuses on the enemy's HP; `shown`: handed back until
 * they stay (`useSettledStates`)
 */
async function shownSeconds(database: ArtCharDatabase, teamId: string) {
  const { i18n, gender } = testNames()
  const saved = database.teams.get(teamId)!
  const teamOpt = saved.teamOpt!
  const members = teamOptMembers(database, teamId)
  const keys = members.map((m) => m.characterKey)
  const written = writtenRotationOf(database, rotationIdOf(teamId))
  const applications = await playedApplications(
    {
      kqm: false,
      text: written.text,
      opener: written.opener,
      timing: parseTiming(written.timing || null),
      frameData: {},
      team: simTeamFor(members, database),
      names: memberNamesOf(members, i18n, gender),
      members,
      database,
      teamId,
      gender,
    },
    () => false
  )
  const estimate = (states: RunAttackState[] | undefined) => {
    const settings = teamOptCurrentSettings(database, teamId, teamOpt, states)
    const fight = fightTeamOf({
      members: keys,
      evaluation: evaluateTeamRotation(database, teamId, gender, settings),
      attacks: teamOpt.attacks,
      teamData: {},
      rotationTime: teamOpt.rotationTime,
      enemyOverride: saved.enemyOverride,
      applications,
      cocoon: fightEvaluations(database, teamId, gender, settings, {
        cocoon: false,
        opening: applications!.opening!.attacks,
      }),
    })
    return enemyFight(saved, fight!)
  }
  const plain = estimate(undefined)!
  let shown = plain
  const seen = ['null']
  for (let i = 0; i < 8; i++) {
    const states = enemyHpStates(keys, shown)
    const key = JSON.stringify(states ?? null)
    if (seen.slice(-2).includes(key))
      return { plain: plain.seconds, shown: shown.seconds }
    seen.push(key)
    shown = estimate(states)!
  }
  throw new Error('The bonuses on the enemy’s HP do not settle.')
}

const names = {
  ...testNames(),
  nameOf: ({ id }: StygianBoss) => `Against ${id}`,
}
/** The user's database as searched, and a copy with the teams saved */
let user: ArtCharDatabase
let database: ArtCharDatabase
let outcome: ThreeOutcome
let ids: string[]

beforeAll(async () => {
  localStorage.clear()
  user = userDatabase()
  outcome = await settledTrio(user)
  database = user.clone() as ArtCharDatabase
  ids = await saveThreeTeams(database, outcome, names)
}, 240_000)

afterAll(() => {
  releaseKqmBuilders(0)
  releaseKqmWorkers(0)
})

it('three teams, each against its boss', () => {
  expect(ids).toHaveLength(3)
  for (const [i, id] of ids.entries()) {
    const team = database.teams.get(id)!
    expect(team.name).toBe(`Against ${TEAMS[i]!.boss}`)
    // (a Stygian boss drops no Energy: both tabs open so)
    for (const tab of [team.teamOpt!, team.teamOpt!.kqm!])
      expect(calculatorGameMode(tab.energyCalculator)).toBe('stygian')
    for (const enemy of [team, team.teamOpt!.kqm!.enemy!]) {
      const applied = appliedStygianPreset(enemy)!
      expect(applied.boss.id).toBe(TEAMS[i]!.boss)
      expect(applied.difficulty).toBe(DIFFICULTY)
      expect(startsWithoutEnergy(enemy)).toBe(true)
    }
  }
})

it('the time Team optimize shows', async () => {
  // (a boss whose mechanics are simulated, and one that is HP ÷ DPS)
  expect(TEAMS.map(({ boss }) => hpOverDps(boss))).toEqual([false, false, true])
  for (const [i, id] of ids.entries()) {
    const { boss, seconds } = outcome.rows[i]!
    const { plain, shown } = await shownSeconds(database, id)
    expect
      .soft(Math.abs(seconds! / shown! - 1), `${boss.id}`)
      .toBeLessThan(5e-3)
    // (Wolf's Gravestone and Diluc's C1 count)
    if (boss.id === PLAIN) expect(1 - shown! / plain!).toBeGreaterThan(0.01)
  }
})

it('nothing in two teams', () => {
  const members = ids.map((id) => teamOptMembers(database, id))
  const twice = (all: readonly string[]) =>
    all.filter((x, i) => all.indexOf(x) !== i)
  expect(
    twice(members.flat().map((m) => charKeyToLocCharKey(m.characterKey)))
  ).toEqual([])
  const real = members.flat().filter((m) => !m.isTc)
  expect(real).toHaveLength(4)
  expect(
    twice(
      real.flatMap((m) => [
        m.weaponId!,
        ...Object.values(m.artifactIds).map((id) => id!),
      ])
    )
  ).toEqual([])
  // each owned member's TC build on a copy of the user's own, no copy counted twice
  const worn = new Set(real.map((m) => m.weaponId))
  const free = user.weapons.values.filter((w) => !worn.has(w.id))
  let dealt = 0
  for (const [i, id] of ids.entries())
    for (const datum of database.teams.get(id)!.loadoutData) {
      if (datum!.buildType !== 'tc') continue
      const { characterKey, weapon } = database.buildTcs.get(datum!.buildTcId)!
      if (
        !OWNED.includes(characterKey) ||
        outcome.rows[i]!.unowned.includes(characterKey)
      )
        continue
      const at = free.findIndex(
        (w) => w.key === weapon.key && w.refinement === weapon.refinement
      )
      expect(at, `${characterKey}: ${weapon.key}`).toBeGreaterThanOrEqual(0)
      free.splice(at, 1)
      dealt++
    }
  expect(dealt).toBe(LOOSE.length)
})

it('a failure on the third leaves the database as it was', async () => {
  localStorage.clear()
  const copy = user.clone() as ArtCharDatabase
  const [one, two, last] = outcome.rows
  const row = last!.row!
  const rotation = { ...row.rotation, text: '???' }
  const before = stored(copy)
  const failing = {
    ...outcome,
    rows: [one!, two!, { ...last!, row: { ...row, rotation } }],
  }
  await expect(saveThreeTeams(copy, failing, names)).rejects.toThrow(
    'The rotation could not be played.'
  )
  expect(stored(copy)).toBe(before)
  expect(localStorage).toHaveLength(0)
  // (and can be saved as it is then)
  expect(await saveThreeTeams(copy, outcome, names)).toHaveLength(3)
})

it('a row not settled is not saved', async () => {
  const copy = user.clone() as ArtCharDatabase
  const [one, two, last] = outcome.rows
  const rows = [one!, { ...two!, settled: false }, last!]
  const made = await saveThreeTeams(copy, { ...outcome, rows }, names)
  expect(copy.teams.keys).toEqual(made)
  expect(
    made.map((id) => appliedStygianPreset(copy.teams.get(id)!)!.boss.id)
  ).toEqual([1014061, PLAIN])
})
