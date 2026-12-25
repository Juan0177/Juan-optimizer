// juanlab: the three teams of Stygian Onslaught, what the slow tests of a team's time share
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import {
  enemyFight,
  MOONGECKO_BOSS,
  stygianBosses,
  teamDps,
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
import type { ArtCharDatabase, TeamEnemy } from '@genshin-optimizer/gi/db'
import { validateTeamEnemy } from '@genshin-optimizer/gi/db'
import { kqmStandardOf, releaseKqmWorkers } from '@genshin-optimizer/gi/solver'
import { expect } from 'vitest'
import {
  fightEvaluations,
  fightTeamOf,
  playedApplications,
} from '../../fightTeam'
import { memberNamesOf } from '../../memberNames'
import { applySavedRotationAsync, simTeamFor } from '../../rotationReplay'
import type { CandidateTeam, SearchSetting } from '../candidateTeam'
import { searchSnapshot } from '../candidateTeam'
import { saveBestTeam } from '../saveTeam'
import type { BestTeamRow } from '../searchRows'
import { createTeamRunner } from '../teamRunner'
import { TEXT, testDatabase, testNames } from '../testTeams'
import { bossEnemy } from './season'
import { rowFightTeam, rowSeconds } from './teamFight'

export const boss = (id: number): StygianBoss =>
  stygianBosses.find((b) => b.id === id)!
/** Chimeric Shellspinner, Guardian Blade of Drifting Snow: they cannot be frozen */
export const IMMUNE = [boss(1014061), boss(1012063)]
/** Battle-Hardened Lightkeeper: it can, every RES 10%, its mechanics not simulated (HP ÷ DPS) */
export const PLAIN = boss(1004062)
/** Battle-Hardened Iktomisaurus: every RES 70% or more, where this season's bosses have 10% */
export const IKTOMISAURUS = boss(1005062)

/** Its cocoon and Disentangled change the team's damage */
export const MOONGECKO = boss(MOONGECKO_BOSS)

export interface Gear {
  weapon: WeaponKey
  refinement: 1 | 5
  set: ArtifactSetKey
  /** The set's stars (default: 5) */
  rarity?: 4 | 5
  /** Sands, goblet, circlet */
  mains: [MainStatKey, MainStatKey, MainStatKey]
  constellation?: number
}
export const HU_TAO: Gear = {
  weapon: 'StaffOfHoma',
  refinement: 1,
  set: 'CrimsonWitchOfFlames',
  mains: ['hp_', 'pyro_dmg_', 'critRate_'],
}
export const YELAN: Gear = {
  weapon: 'FavoniusWarbow',
  refinement: 5,
  set: 'EmblemOfSeveredFate',
  mains: ['enerRech_', 'hydro_dmg_', 'critRate_'],
}
export const AYAKA: Gear = {
  weapon: 'MistsplitterReforged',
  refinement: 1,
  set: 'BlizzardStrayer',
  mains: ['atk_', 'cryo_dmg_', 'critDMG_'],
}
/** Its shred, up for part of a rotation */
export const KAZUHA: Gear = {
  weapon: 'IronSting',
  refinement: 5,
  set: 'ViridescentVenerer',
  mains: ['eleMas', 'eleMas', 'eleMas'],
}
export const AYAKA_MEMBERS: CharacterKey[] = [
  'KamisatoAyaka',
  'Shenhe',
  'SangonomiyaKokomi',
  'KaedeharaKazuha',
]
export const AYAKA_TEXT =
  'KaedeharaKazuha E Q -> SangonomiyaKokomi E -> Shenhe E Q -> KamisatoAyaka D E Q N2 CA N2 CA -> KaedeharaKazuha E -> KamisatoAyaka D N2 CA N2 CA'
export const DILUC: Gear = {
  weapon: 'WolfsGravestone',
  refinement: 1,
  set: 'CrimsonWitchOfFlames',
  mains: ['atk_', 'pyro_dmg_', 'critRate_'],
  constellation: 1,
}
const SUBSTATS: { key: SubstatKey; value: number }[] = [
  { key: 'critDMG_', value: 21 },
  { key: 'enerRech_', value: 11.7 },
  { key: 'atk_', value: 9.9 },
  { key: 'critRate_', value: 3.9 },
]

function wear(
  database: ArtCharDatabase,
  key: CharacterKey,
  { weapon, refinement, set, rarity = 5, mains, constellation = 0 }: Gear
) {
  const location = charKeyToLocCharKey(key)
  database.chars.set(key, {
    key,
    level: 90,
    ascension: 6,
    talent: { auto: 9, skill: 9, burst: 8 },
    constellation,
  })
  database.weapons.new({
    key: weapon,
    level: 90,
    ascension: 6,
    refinement,
    location,
    lock: false,
  })
  const main: MainStatKey[] = ['hp', 'atk', ...mains]
  allArtifactSlotKeys.forEach((slotKey, i) => {
    database.arts.new({
      setKey: set,
      slotKey,
      level: rarity * 4,
      rarity,
      mainStatKey: main[i]!,
      location,
      lock: false,
      substats: SUBSTATS.filter((s) => s.key !== main[i]),
    })
  })
}

export interface Ran {
  setting: SearchSetting
  team: CandidateTeam
  row: BestTeamRow
}

/** Estimates of one team, each from nothing against its enemy (the same enemy: made once) */
export function teamCase(
  members: CharacterKey[],
  text: string,
  gears: Partial<Record<CharacterKey, Gear>>
) {
  const { database } = testDatabase()
  for (const [k, gear] of Object.entries(gears) as [CharacterKey, Gear][])
    wear(database, k, gear)
  const ran = new Map<string, Promise<Ran>>()
  const run = async (enemy: TeamEnemy): Promise<Ran> => {
    const snapshot = searchSnapshot(database, '', false)
    const setting: SearchSetting = {
      snapshot,
      work: snapshot.clone() as ArtCharDatabase,
      openTeamId: '',
      kqmTab: false,
      standard: kqmStandardOf({ rolls: 28 }),
      enemy,
      ...testNames(),
    }
    const made = await createTeamRunner({
      run: optimizeTeamKqm,
      isCancelled: () => false,
      isOpen: () => false,
    }).calculate(
      setting,
      { members, score: 1, rotation: { kind: 'library', text, opener: '' } },
      'estimate'
    )
    if (made.kind !== 'row') throw new Error(`No row: ${made.kind}`)
    const { row, team } = made
    expect(team.own).toEqual(Object.keys(gears))
    // (each hit's damage under its own element, none lost: a run counts hits of gear it only tried)
    const fight = await rowFightTeam({ setting, team, row })
    expect.soft(teamDps(fight!) / row.dps).toBeCloseTo(1, 6)
    return { setting, team, row }
  }
  return {
    database,
    estimate: (enemy: TeamEnemy) => {
      const key = JSON.stringify(enemy)
      const kept = ran.get(key) ?? run(enemy)
      ran.set(key, kept)
      return kept
    },
  }
}

export const HU_TAO_TEAM = teamCase(
  ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'],
  TEXT,
  {
    HuTao: HU_TAO,
    Yelan: YELAN,
  }
)
export const against = (b: StygianBoss) => bossEnemy(b, 'fearless')
export const times = (
  ran: Ran,
  bosses: readonly StygianBoss[],
  over: Partial<Parameters<typeof rowSeconds>[0]> = {}
) => rowSeconds({ ...ran, bosses, difficulty: 'fearless', ...over })

/**
 * What Team optimize shows for the row saved as a team, against this boss: its attacks played again,
 * evaluated with the builds it was saved on and timed as `useTeamFight` does, the bonuses on the
 * enemy's HP handed back until they stay (`useSettledStates`)
 */
export async function shownSeconds(
  user: ArtCharDatabase,
  row: BestTeamRow,
  b: StygianBoss
) {
  const database = user.clone() as ArtCharDatabase
  const { i18n, gender } = testNames()
  const teamId = await saveBestTeam(database, row, {
    name: 'Saved',
    i18n,
    gender,
    openTeamId: '',
    kqm: false,
  })
  const enemy = validateTeamEnemy(against(b))!
  database.teams.set(teamId, { ...enemy })
  const played = await applySavedRotationAsync(database, teamId, {
    kqm: false,
    i18n,
    gender,
  })
  expect(played).toBe(true)
  const teamOpt = database.teams.get(teamId)!.teamOpt!
  const members = teamOptMembers(database, teamId)
  const keys = members.map((m) => m.characterKey)
  const applications = await playedApplications(
    {
      kqm: false,
      text: row.rotation.text,
      opener: row.rotation.opener,
      timing: parseTiming(row.timing || null),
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
      enemyOverride: enemy.enemyOverride,
      applications,
      cocoon: fightEvaluations(database, teamId, gender, settings, {
        cocoon: b.id === MOONGECKO_BOSS,
        opening: applications!.opening!.attacks,
      }),
    })
    return enemyFight(enemy, fight!)
  }
  const plain = estimate(undefined)
  let shown = plain
  const seen = ['null']
  for (let i = 0; i < 8; i++) {
    const states = enemyHpStates(keys, shown)
    const key = JSON.stringify(states ?? null)
    if (seen.slice(-2).includes(key))
      return { plain: plain?.seconds, shown: shown?.seconds }
    seen.push(key)
    shown = estimate(states)
  }
  throw new Error('The bonuses on the enemy’s HP do not settle.')
}

/** How far a time is from another (a share) */
export function gap(seconds: number | undefined, from: number | undefined) {
  if (!seconds || !from) throw new Error(`No time: ${seconds}, ${from}`)
  return Math.abs(seconds / from - 1)
}

/** Lets go of what the runs hold, once a file's tests are done */
export function releaseRuns() {
  releaseKqmBuilders(0)
  releaseKqmWorkers(0)
}
