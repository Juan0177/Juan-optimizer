// juanlab: find the best teams, a team of real builds scores what Team optimize shows for it

import {
  kqmValues,
  optimizeTeamKqm,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  evaluateTeamRotation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import { rotationTemplates } from '@genshin-optimizer/engine/sim'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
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
import {
  defaultTeamOptKqm,
  initTeamOpt,
  TEAM_OPT_MAX_ATTACKS,
} from '@genshin-optimizer/gi/db'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { getCharWeaponType } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { applySavedRotationAsync } from '../rotationReplay'
import { findBestTeams } from './search'
import { teamDamage } from './searchRows'
import { libraryOf, stored, testDatabase, testNames } from './testTeams'

const names = testNames()
const members: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
const TEXT =
  'Zhongli hE -> Xingqiu E Q N1 -> Yelan E Q N2 -> HuTao E 8[N2 CA J] 3[N5] -> Zhongli'

interface Gear {
  weapon: WeaponKey
  refinement?: 1 | 5
  set: ArtifactSetKey
  mains: [MainStatKey, MainStatKey, MainStatKey]
  constellation?: number
}
type Gears = Partial<Record<CharacterKey, Gear>>
const GEAR: Gears = {
  HuTao: {
    weapon: 'StaffOfHoma',
    set: 'CrimsonWitchOfFlames',
    mains: ['hp_', 'pyro_dmg_', 'critRate_'],
    constellation: 1,
  },
  Yelan: {
    weapon: 'FavoniusWarbow',
    refinement: 5,
    set: 'EmblemOfSeveredFate',
    mains: ['enerRech_', 'hydro_dmg_', 'critRate_'],
  },
  Xingqiu: {
    weapon: 'SacrificialSword',
    refinement: 5,
    set: 'NoblesseOblige',
    mains: ['atk_', 'hydro_dmg_', 'critRate_'],
    constellation: 6,
  },
  Zhongli: {
    weapon: 'BlackTassel',
    refinement: 5,
    set: 'TenacityOfTheMillelith',
    mains: ['hp_', 'hp_', 'hp_'],
  },
}

const SUBSTATS: { key: SubstatKey; value: number }[] = [
  { key: 'critDMG_', value: 21 },
  { key: 'enerRech_', value: 11.7 },
  { key: 'atk_', value: 9.9 },
  { key: 'eleMas', value: 40 },
]

function artifacts(
  database: ArtCharDatabase,
  { set, mains }: Gear,
  level: number,
  on?: CharacterKey
) {
  const [sands, goblet, circlet] = mains
  const main: Record<ArtifactSlotKey, MainStatKey> = {
    flower: 'hp',
    plume: 'atk',
    sands,
    goblet,
    circlet,
  }
  return Object.fromEntries(
    allArtifactSlotKeys.map((slotKey) => [
      slotKey,
      database.arts.new({
        setKey: set,
        slotKey,
        level,
        rarity: 5,
        mainStatKey: main[slotKey],
        location: on ? charKeyToLocCharKey(on) : '',
        lock: false,
        substats: SUBSTATS.filter((s) => s.key !== main[slotKey]),
      }),
    ])
  )
}

function wear(
  database: ArtCharDatabase,
  key: CharacterKey,
  gear: Gear,
  level: number
) {
  database.chars.set(key, {
    key,
    level: 90,
    ascension: 6,
    talent: { auto: 9, skill: 9, burst: 8 },
    constellation: gear.constellation ?? 0,
  })
  database.weapons.new({
    key: gear.weapon,
    level: 90,
    ascension: 6,
    refinement: gear.refinement ?? 1,
    location: charKeyToLocCharKey(key),
    lock: false,
  })
  artifacts(database, gear, level, key)
}

/** The team open on Team optimize with its written rotation, everyone wearing real gear */
function realTeam({
  level = 20,
  text = TEXT,
  team = members,
  gears = GEAR,
} = {}) {
  const made = testDatabase()
  const { database } = made
  for (const k of team) wear(database, k, gears[k]!, level)
  const teamId = made.team(team)
  database.teams.set(teamId, { teamOpt: initTeamOpt() })
  database.teams.setRotationFields(teamId, { Text: text })
  return { database, teamId, team, text }
}

/** What Team optimize shows for its saved rotation, played now */
async function shown(database: ArtCharDatabase, teamId: string) {
  expect(
    await applySavedRotationAsync(database, teamId, { kqm: false, ...names })
  ).toBe(true)
  const teamOpt = database.teams.get(teamId)!.teamOpt!
  const { total } = evaluateTeamRotation(
    database,
    teamId,
    'F',
    teamOptCurrentSettings(database, teamId, teamOpt)
  )!
  return { total, seconds: teamOpt.rotationTime! }
}

async function searched(
  { database, teamId, team }: ReturnType<typeof realTeam>,
  kqmTab = false
) {
  const before = stored(database)
  const { rows, left } = await findBestTeams({
    database,
    openTeamId: teamId,
    kqmTab,
    main: team[0]!,
    pool: team.slice(1),
    locked: team.slice(1),
    standard: 'good',
    rollKey: 'standard:good',
    library: libraryOf(),
    ...names,
  })
  expect(left.failed).toBe(0)
  expect(rows).toHaveLength(1)
  expect(stored(database)).toBe(before)
  return rows[0]!
}

async function expectParity(real: ReturnType<typeof realTeam>, name: string) {
  const row = await searched(real)
  const expected = await shown(real.database, real.teamId)
  expect(row.stage).toBe('full')
  expect(row.current).toBe(true)
  expect(row.rotation.kind).toBe('written')
  expect.soft(row.total / expected.total, name).toBeCloseTo(1, 3)
  expect.soft(row.seconds, name).toBe(expected.seconds)
  expect
    .soft(row.dps / (expected.total / expected.seconds), name)
    .toBeCloseTo(1, 3)
  return { row, expected }
}

describe('a team of real builds scores what Team optimize shows for the same rotation, enemy and switches', () => {
  it('as they are worn', async () => {
    await expectParity(realTeam(), 'worn')
  })

  it('with kits whose hits are random, 1.7% apart at KQM’s own 8 samples', async () => {
    const buffer = {
      refinement: 5,
      set: 'ViridescentVenerer',
      mains: ['atk_', 'anemo_dmg_', 'critRate_'],
    } as const
    const gears: Gears = {
      ...GEAR,
      Wanderer: { ...buffer, weapon: 'FavoniusCodex' } as Gear,
      Faruzan: { ...buffer, weapon: 'SacrificialBow' } as Gear,
      Bennett: { ...buffer, weapon: 'FavoniusSword' } as Gear,
    }
    await expectParity(
      realTeam({
        gears,
        team: ['Wanderer', 'Faruzan', 'Bennett', 'Zhongli'],
        text: 'Zhongli hE -> Faruzan E Q -> Bennett E Q -> Wanderer E N3 CA N3 CA N3 CA Q',
      }),
      'random hits'
    )
  })

  it('on a saved build chosen in the open team', async () => {
    const real = realTeam()
    const worn = await searched(real)
    const { database, teamId } = real
    const weaponId = database.weapons.new({
      key: 'DragonsBane',
      level: 90,
      ascension: 6,
      refinement: 5,
      location: '',
      lock: false,
    })
    const artifactIds = artifacts(
      database,
      { ...GEAR.HuTao!, set: 'ShimenawasReminiscence' },
      16
    )
    const buildId = database.builds.new({
      name: 'chosen',
      characterKey: 'HuTao',
      weaponId,
      artifactIds,
    })
    database.teams.set(teamId, (team) => {
      const datum = team.loadoutData[0]!
      datum.buildType = 'real'
      datum.buildId = buildId
    })
    const { row } = await expectParity(real, 'saved build')
    expect(row.sources.HuTao).toEqual({ kind: 'own', from: 'team' })
    expect(Math.abs(row.total / worn.total - 1)).toBeGreaterThan(0.05)
  })

  it('against the enemy of the tab it is opened from', async () => {
    const real = realTeam()
    const { database, teamId, text } = real
    database.teams.set(teamId, (team) => {
      team.teamOpt!.kqm = {
        ...defaultTeamOptKqm,
        attacks: {},
        enemy: {
          enemyOverride: {
            ...team.enemyOverride,
            enemyLevel: 110,
            pyro_enemyRes_: 70,
          },
        },
      }
    })
    database.teams.setRotationFields(`${teamId}_kqm`, { Text: text })
    const { row: team } = await expectParity(real, 'Team optimize’s enemy')
    const kqm = await searched(real, true)
    // (the same enemy given to Team optimize)
    database.teams.set(teamId, (t) => {
      t.enemyOverride = { ...t.teamOpt!.kqm!.enemy!.enemyOverride }
    })
    const expected = await shown(database, teamId)
    expect(kqm.total / expected.total).toBeCloseTo(1, 3)
    expect(kqm.dps / (expected.total / expected.seconds)).toBeCloseTo(1, 3)
    expect(kqm.total).toBeLessThan(team.total * 0.8)
  })

  it('with artifacts below +20', async () => {
    const low = await expectParity(realTeam({ level: 12 }), '+12')
    const high = await searched(realTeam())
    expect(low.row.total).toBeLessThan(high.total * 0.95)
  })
})

describe('a team past the attacks Team optimize keeps', () => {
  it('has the damage of all of them, and tells whose are too many', async () => {
    const template = rotationTemplates.find(
      (t) => t.characterKey === 'Mitya' && t.members.length === 4
    )!
    const team = [...template.members]
    const gears = Object.fromEntries(
      team.map((k) => [
        k,
        {
          weapon: { sword: 'FavoniusSword', catalyst: 'FavoniusCodex' }[
            getCharWeaponType(k) as 'sword'
          ],
          refinement: 5,
          set: 'NoblesseOblige',
          mains: ['atk_', 'atk_', 'critRate_'],
          constellation: 6,
        } as Gear,
      ])
    )
    const real = realTeam({ team, gears, text: template.text })
    const { database, teamId } = real
    const row = await searched(real)
    const played = row.result.played!.attacks
    expect(row.overCap.length).toBeGreaterThan(0)
    expect(row.overCap).toEqual(
      row.members.filter((k) => played[k]!.length > TEAM_OPT_MAX_ATTACKS)
    )
    // Team optimize with nothing dropped
    const expected = await shown(database, teamId)
    const teamOpt = database.teams.get(teamId)!.teamOpt!
    const whole = evaluateTeamRotation(
      database,
      teamId,
      'F',
      teamOptCurrentSettings(database, teamId, { ...teamOpt, attacks: played })
    )!
    expect(row.total / whole.total).toBeCloseTo(1, 3)
    expect(row.total).toBeGreaterThan(expected.total * 1.01)
  })
})

describe('a team with a TC member, run in full', () => {
  it('has a row of its damage, on no more rolls than asked', async () => {
    const real = realTeam()
    const { database, teamId } = real
    // (Zhongli's pieces taken off: a TC build)
    for (const id of Object.values(
      database.chars.get('Zhongli')!.equippedArtifacts
    ))
      if (id) database.arts.set(id, { location: '' })
    // (a bonus of a real member's own, which must count once in what a TC roll does)
    const huTao = database.teams.get(teamId)!.loadoutData[0]!.teamCharId
    database.teamChars.set(huTao, { bonusStats: { atk: 1500, critRate_: 60 } })
    const before = stored(database)
    let run: Parameters<typeof optimizeTeamKqm>[0] | undefined
    const { rows } = await findBestTeams({
      run: (a) => optimizeTeamKqm((run = a)),
      database,
      openTeamId: teamId,
      kqmTab: false,
      main: 'HuTao',
      pool: members.slice(1),
      locked: members.slice(1),
      standard: kqmStandardOf({ rolls: 28 }),
      rollKey: 'custom:28',
      library: libraryOf(),
      ...names,
    })
    const [row] = rows
    expect(rows).toHaveLength(1)
    expect(row!.stage).toBe('full')
    expect(row!.result.optimized).toEqual(['Zhongli'])
    const zhongli = row!.sources.Zhongli
    if (zhongli?.kind !== 'tc') throw new Error('not a TC build')
    expect(zhongli.asked).toBe(28)
    expect(zhongli.rolls).toBeGreaterThan(0)
    expect(zhongli.rolls).toBeLessThanOrEqual(28)
    expect(row!.dps * row!.seconds).toBeCloseTo(row!.total, 0)
    expect(stored(database)).toBe(before)
    // (what a roll does is read off the run's own damage)
    const damage = teamDamage(run!.database, run!, 'F', row!.result, 'Zhongli')
    expect(
      damage(kqmValues(row!.result.builds.Zhongli!)) / row!.total
    ).toBeCloseTo(1, 6)
  })
})
