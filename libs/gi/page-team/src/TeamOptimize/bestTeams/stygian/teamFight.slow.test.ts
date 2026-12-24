// juanlab: the three teams of Stygian Onslaught, a team's time from one run against a neutral enemy
import type { StygianBoss } from '@genshin-optimizer/engine/fight'
import { stygianBosses, teamDps } from '@genshin-optimizer/engine/fight'
import {
  optimizeTeamKqm,
  releaseKqmBuilders,
} from '@genshin-optimizer/engine/optimizers/kqm'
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
import { kqmStandardOf, releaseKqmWorkers } from '@genshin-optimizer/gi/solver'
import { afterAll, describe, expect, it } from 'vitest'
import type { SearchSetting } from '../candidateTeam'
import { searchSnapshot } from '../candidateTeam'
import { createTeamRunner } from '../teamRunner'
import { TEXT, testDatabase, testNames } from '../testTeams'
import { bossEnemy, neutralEnemy } from './season'
import { rowFightTeam, rowSeconds } from './teamFight'

const boss = (id: number): StygianBoss =>
  stygianBosses.find((b) => b.id === id)!
/** Chimeric Shellspinner, Guardian Blade of Drifting Snow: they cannot be frozen */
const IMMUNE = [boss(1014061), boss(1012063)]
/** Battle-Hardened Glacial Wolf: it can */
const WOLF = boss(1009061)
/** Battle-Hardened Iktomisaurus: every RES 70% or more, where this season's bosses have 10% */
const IKTOMISAURUS = boss(1005062)

interface Gear {
  weapon: WeaponKey
  refinement: 1 | 5
  set: ArtifactSetKey
  /** Sands, goblet, circlet */
  mains: [MainStatKey, MainStatKey, MainStatKey]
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
const SUBSTATS: { key: SubstatKey; value: number }[] = [
  { key: 'critDMG_', value: 21 },
  { key: 'enerRech_', value: 11.7 },
  { key: 'atk_', value: 9.9 },
  { key: 'critRate_', value: 3.9 },
]

function wear(
  database: ArtCharDatabase,
  key: CharacterKey,
  { weapon, refinement, set, mains }: Gear
) {
  const location = charKeyToLocCharKey(key)
  database.chars.set(key, {
    key,
    level: 90,
    ascension: 6,
    talent: { auto: 9, skill: 9, burst: 8 },
    constellation: 0,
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

/** Estimates of one team, each from nothing against its enemy: its row and what times it */
function teamCase(
  members: CharacterKey[],
  text: string,
  gears: Partial<Record<CharacterKey, Gear>>
) {
  const { database } = testDatabase()
  for (const [k, gear] of Object.entries(gears) as [CharacterKey, Gear][])
    wear(database, k, gear)
  return async (enemy: TeamEnemy, bosses: readonly StygianBoss[]) => {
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
    const of = { setting, team, row, bosses, difficulty: 'fearless' } as const
    const cancelled = await rowSeconds({ ...of, isCancelled: () => true })
    expect(cancelled).toEqual(bosses.map(() => undefined))
    return { row, seconds: await rowSeconds(of) }
  }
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
    const estimate = teamCase(['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'], TEXT, {
      HuTao: HU_TAO,
      Yelan: YELAN,
    })
    const bosses = [...IMMUNE, WOLF, IKTOMISAURUS]
    const neutral = await estimate(neutralEnemy('fearless', true), bosses)
    for (const list of Object.values(neutral.row.result.played!.attacks))
      for (const attack of list!)
        expect(attack.element, attack.path.join('.')).toBeTruthy()
    for (const [i, b] of bosses.entries()) {
      const own = await estimate(bossEnemy(b, 'fearless'), [b])
      expect
        .soft(gap(neutral.seconds[i], own.seconds[0]), `${b.id}`)
        .toBeLessThan(0.01)
    }
  })

  it('a team that freezes is timed in its own play class', async () => {
    const estimate = teamCase(
      ['KamisatoAyaka', 'Shenhe', 'SangonomiyaKokomi', 'KaedeharaKazuha'],
      'KaedeharaKazuha E Q -> SangonomiyaKokomi E -> Shenhe E Q -> KamisatoAyaka D E Q N2 CA N2 CA -> KaedeharaKazuha E -> KamisatoAyaka D N2 CA N2 CA',
      { KamisatoAyaka: AYAKA }
    )
    const against = (enemy: TeamEnemy) => estimate(enemy, [WOLF])
    const wolf = (await against(bossEnemy(WOLF, 'fearless'))).seconds[0]
    const frozen = await against(neutralEnemy('fearless', false))
    const immune = await against(neutralEnemy('fearless', true))
    expect(gap(frozen.seconds[0], wolf)).toBeLessThan(0.01)
    expect(gap(immune.seconds[0], wolf)).toBeGreaterThan(0.1)
  })
})
