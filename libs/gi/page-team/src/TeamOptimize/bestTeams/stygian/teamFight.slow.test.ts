// juanlab: the three teams of Stygian Onslaught, a team's time from one run against a neutral enemy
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
import { afterAll, describe, expect, it, vi } from 'vitest'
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
import { bossEnemy, neutralEnemy } from './season'
import { bossSeconds, rowFightTeam, rowSeconds } from './teamFight'

const boss = (id: number): StygianBoss =>
  stygianBosses.find((b) => b.id === id)!
/** Chimeric Shellspinner, Guardian Blade of Drifting Snow: they cannot be frozen */
const IMMUNE = [boss(1014061), boss(1012063)]
/** Battle-Hardened Glacial Wolf: it can */
const WOLF = boss(1009061)
/** Battle-Hardened Iktomisaurus: every RES 70% or more, where this season's bosses have 10% */
const IKTOMISAURUS = boss(1005062)

/** Its cocoon and Disentangled change the team's damage */
const MOONGECKO = boss(MOONGECKO_BOSS)

interface Gear {
  weapon: WeaponKey
  refinement: 1 | 5
  set: ArtifactSetKey
  /** Sands, goblet, circlet */
  mains: [MainStatKey, MainStatKey, MainStatKey]
  constellation?: number
}
const HU_TAO: Gear = {
  weapon: 'StaffOfHoma',
  refinement: 1,
  set: 'CrimsonWitchOfFlames',
  mains: ['hp_', 'pyro_dmg_', 'critRate_'],
}
const YELAN: Gear = {
  weapon: 'FavoniusWarbow',
  refinement: 5,
  set: 'EmblemOfSeveredFate',
  mains: ['enerRech_', 'hydro_dmg_', 'critRate_'],
}
const AYAKA: Gear = {
  weapon: 'MistsplitterReforged',
  refinement: 1,
  set: 'BlizzardStrayer',
  mains: ['atk_', 'cryo_dmg_', 'critDMG_'],
}
const DILUC: Gear = {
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
  { weapon, refinement, set, mains, constellation = 0 }: Gear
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
      level: 20,
      rarity: 5,
      mainStatKey: main[i]!,
      location,
      lock: false,
      substats: SUBSTATS.filter((s) => s.key !== main[i]),
    })
  })
}

interface Ran {
  setting: SearchSetting
  team: CandidateTeam
  row: BestTeamRow
}

/** Estimates of one team, each from nothing against its enemy (the same enemy: made once) */
function teamCase(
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

const HU_TAO_TEAM = teamCase(['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'], TEXT, {
  HuTao: HU_TAO,
  Yelan: YELAN,
})
const against = (b: StygianBoss) => bossEnemy(b, 'fearless')
const times = (
  ran: Ran,
  bosses: readonly StygianBoss[],
  over: Partial<Parameters<typeof rowSeconds>[0]> = {}
) => rowSeconds({ ...ran, bosses, difficulty: 'fearless', ...over })

/**
 * What Team optimize shows for the row saved as a team, against this boss: its attacks played again,
 * evaluated with the builds it was saved on and timed as `useTeamFight` does, the bonuses on the
 * enemy's HP handed back until they stay (`useSettledStates`)
 */
async function shownSeconds(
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
function gap(seconds: number | undefined, from: number | undefined) {
  if (!seconds || !from) throw new Error(`No time: ${seconds}, ${from}`)
  return Math.abs(seconds / from - 1)
}

afterAll(() => {
  releaseKqmBuilders(0)
  releaseKqmWorkers(0)
})

describe('a team’s time', () => {
  it('a run against the neutral enemy times a boss as a run against that boss does', async () => {
    const bosses = [...IMMUNE, WOLF, IKTOMISAURUS]
    const { estimate } = HU_TAO_TEAM
    const neutral = await estimate(neutralEnemy('fearless', true))
    for (const list of Object.values(neutral.row.result.played!.attacks))
      for (const attack of list!)
        expect(attack.element, attack.path.join('.')).toBeTruthy()
    const seconds = await times(neutral, bosses)
    for (const [i, b] of bosses.entries()) {
      const [own] = await times(await estimate(against(b)), [b])
      expect.soft(gap(seconds[i], own), `${b.id}`).toBeLessThan(0.01)
    }
    expect(await times(neutral, bosses, { isCancelled: () => true })).toEqual(
      bosses.map(() => undefined)
    )
  })

  it('a team that freezes is timed in its own play class', async () => {
    const { estimate } = teamCase(
      ['KamisatoAyaka', 'Shenhe', 'SangonomiyaKokomi', 'KaedeharaKazuha'],
      'KaedeharaKazuha E Q -> SangonomiyaKokomi E -> Shenhe E Q -> KamisatoAyaka D E Q N2 CA N2 CA -> KaedeharaKazuha E -> KamisatoAyaka D N2 CA N2 CA',
      { KamisatoAyaka: AYAKA }
    )
    const onWolf = async (enemy: TeamEnemy) =>
      (await times(await estimate(enemy), [WOLF]))[0]
    const wolf = await onWolf(against(WOLF))
    const frozen = await onWolf(neutralEnemy('fearless', false))
    const immune = await onWolf(neutralEnemy('fearless', true))
    expect(gap(frozen, wolf)).toBeLessThan(0.01)
    expect(gap(immune, wolf)).toBeGreaterThan(0.1)
  })
})

it('a run from full Energy: no time against a boss, said once', async () => {
  const { team, ...ran } = await HU_TAO_TEAM.estimate(against(WOLF))
  const { teamOpt } = team
  const enemy = {
    ...teamOpt.kqm!.enemy!,
    fightSettings: { fullEnergy: true },
  }
  const full = {
    ...ran,
    team: { ...team, teamOpt: { ...teamOpt, kqm: { ...teamOpt.kqm!, enemy } } },
  }
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    expect(await times(full, [WOLF, WOLF])).toEqual([undefined, undefined])
    expect(error).toHaveBeenCalledTimes(1)
    const fight = await rowFightTeam(full)
    expect(teamDps(fight!)).toBeGreaterThan(0)
    expect(bossSeconds(fight!, WOLF, 'fearless')).toBeUndefined()
    expect(error).toHaveBeenCalledTimes(2)
  } finally {
    error.mockRestore()
  }
})

describe('the time Team optimize shows for the team once saved', () => {
  it('a team with no bonus on the enemy’s HP: the same with and without them', async () => {
    const { database, estimate } = HU_TAO_TEAM
    const ran = await estimate(against(WOLF))
    const [seconds] = await times(ran, [WOLF])
    const saved = await shownSeconds(database, ran.row, WOLF)
    expect(gap(seconds, saved.shown)).toBeLessThan(0.005)
    expect(await times(ran, [WOLF], { hpBonuses: true })).toEqual([seconds])
  })

  const DILUC_TEAM = teamCase(
    ['Diluc', 'Escoffier', 'Citlali', 'Bennett'],
    'Escoffier E -> Bennett E D Q N1 -> Citlali E Q -> Diluc E E N4 E N2 Q -> Bennett E -> Diluc E N1 E N1 E -> Escoffier',
    { Diluc: DILUC }
  )

  it('Diluc’s C1 and Wolf’s Gravestone: for their part of the fight', async () => {
    const { database, estimate } = DILUC_TEAM
    const ran = await estimate(against(WOLF))
    const [without] = await times(ran, [WOLF])
    const [seconds] = await times(ran, [WOLF], { hpBonuses: true })
    const saved = await shownSeconds(database, ran.row, WOLF)
    expect(gap(without, saved.plain)).toBeLessThan(0.005)
    expect(gap(seconds, saved.shown)).toBeLessThan(0.005)
    expect(gap(without, seconds)).toBeGreaterThan(0.02)
  })

  it('the Moongecko: in its cocoon and after it', async () => {
    const { database, estimate } = DILUC_TEAM
    const ran = await estimate(against(MOONGECKO))
    const [seconds] = await times(ran, [MOONGECKO], { hpBonuses: true })
    const saved = await shownSeconds(database, ran.row, MOONGECKO)
    expect(gap(seconds, saved.shown)).toBeLessThan(0.005)
    // (its cocoon's damage is asked for, or there is no time)
    const fight = await rowFightTeam({ ...ran, cocoon: true })
    const [plain] = await times(ran, [MOONGECKO])
    expect(bossSeconds(fight!, MOONGECKO, 'fearless')).toBe(plain)
    const without = await rowFightTeam(ran)
    expect(bossSeconds(without!, MOONGECKO, 'fearless')).toBeUndefined()
  })
})
