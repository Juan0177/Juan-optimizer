// juanlab: find the best teams, a saved row opened in Team optimize shows the DPS of the row
import { deepClone } from '@genshin-optimizer/common/util'
import { automaticEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { optimizeTeamKqm } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  evaluateTeamRotation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import {
  defaultTeamOptKqm,
  initCharTC,
  initTeamOpt,
  TEAM_OPT_MAX_ATTACKS,
} from '@genshin-optimizer/gi/db'
import { kqmStandardOf } from '@genshin-optimizer/gi/solver'
import { describe, expect, it } from 'vitest'
import { applySavedRotationAsync } from '../rotationReplay'
import { kqmRotationId } from '../rotationStore'
import { kqmBackgroundReplayOf } from '../useKqmRun'
import { tabTeamOpt } from './candidateTeam'
import { searchMainRolls } from './mainRolls'
import { memberGear } from './memberGear'
import { saveBestTeam } from './saveTeam'
import type { FindBestTeamsArgs } from './search'
import { findBestTeams } from './search'
import { built } from './testRuns'
import { entry, libraryOf, TEXT, testDatabase, testNames } from './testTeams'

const HU_TAO: CharacterKey[] = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli']
const WANDERER: CharacterKey[] = ['Wanderer', 'Faruzan', 'Bennett', 'Zhongli']
const WANDERER_TEXT =
  'Zhongli hE -> Faruzan E Q -> Bennett E Q -> Wanderer E N3 CA N3 CA N3 CA Q'

/** What Team optimize shows for its saved attacks */
function shown(database: ArtCharDatabase, teamId: string) {
  const teamOpt = database.teams.get(teamId)!.teamOpt!
  const { total } = evaluateTeamRotation(
    database,
    teamId,
    'F',
    teamOptCurrentSettings(database, teamId, teamOpt)
  )!
  return total / teamOpt.rotationTime!
}

async function searchAndSave(
  members: CharacterKey[],
  text: string,
  real: CharacterKey[],
  kqm = false,
  setUp: (database: ArtCharDatabase, teamId: string) => void = () => {},
  constellations?: FindBestTeamsArgs['constellations'],
  /** Those on a TC build the user saved */
  savedTcs: CharacterKey[] = [],
  /** Those built of the free pieces */
  free: CharacterKey[] = []
) {
  const { database, team } = testDatabase()
  for (const k of real) built(database, k)
  // (the open team is another one)
  const openTeamId = team([members[0]!, 'Diona'])
  database.teams.set(openTeamId, { teamOpt: initTeamOpt() })
  setUp(database, openTeamId)
  const names = testNames()
  const { rows } = await findBestTeams({
    database,
    openTeamId,
    kqmTab: kqm,
    main: members[0]!,
    pool: members.slice(1),
    locked: members.slice(1),
    standard: kqmStandardOf({ rolls: 28 }),
    rollKey: 'custom:28',
    constellations,
    ...(free.length && { mode: 'fill' as const }),
    library: libraryOf(entry(members, text)),
    ...names,
  })
  const row = rows[0]!
  expect(row.stage).toBe('full')
  expect(members.filter((k) => row.sources[k]!.kind === 'own')).toEqual(
    members.filter((k) => [...real, ...savedTcs, ...free].includes(k))
  )
  const teamId = await saveBestTeam(database, row, {
    name: 'Saved',
    openTeamId,
    kqm,
    ...names,
  })
  // (it says so when Team optimize drops attacks of theirs, and only then)
  const { attacks } = database.teams.get(teamId)!.teamOpt!
  expect
    .soft(row.overCap)
    .toEqual(
      row.members.filter((k) => attacks[k]!.length >= TEAM_OPT_MAX_ATTACKS)
    )
  const ratio = shown(database, teamId) / row.dps
  // (played again, as its page does when something changed)
  await applySavedRotationAsync(database, teamId, { kqm: false, ...names })
  const again = shown(database, teamId) / row.dps
  console.info(members[0], real.length, kqm, row.dps, ratio, again)
  expect.soft(ratio).toBeCloseTo(1, 3)
  expect.soft(again).toBeCloseTo(1, 3)
  return { database, teamId, row }
}

it('with one TC member', async () => {
  await searchAndSave(HU_TAO, TEXT, ['HuTao', 'Yelan', 'Xingqiu'])
})

it('with TC builds the user saved: used as they are, the main’s rolls counted from its own', async () => {
  let ids: string[] = []
  const { database, teamId, row } = await searchAndSave(
    HU_TAO,
    TEXT,
    ['Yelan'],
    false,
    (db) => {
      const save = (
        key: CharacterKey,
        weapon: WeaponKey,
        set: ArtifactSetKey
      ) => {
        const tc = initCharTC(key, weapon)
        tc.weapon = { key: weapon, level: 90, ascension: 6, refinement: 5 }
        tc.artifact.sets = { [set]: 4 }
        Object.assign(tc.artifact.substats.stats, {
          critRate_: 40,
          critDMG_: 60,
          enerRech_: 60,
        })
        return db.buildTcs.new({ ...tc, name: 'mine' })
      }
      ids = [
        save('HuTao', 'DragonsBane', 'CrimsonWitchOfFlames'),
        save('Xingqiu', 'SacrificialSword', 'EmblemOfSeveredFate'),
      ]
    },
    undefined,
    ['HuTao', 'Xingqiu']
  )
  const used = teamOptMembers(database, teamId).map((m) => [
    m.characterKey,
    m.loadoutDatum.buildType,
    m.loadoutDatum.buildTcId,
  ])
  expect(used).toContainEqual(['HuTao', 'tc', ids[0]])
  expect(used).toContainEqual(['Xingqiu', 'tc', ids[1]])
  expect(memberGear(database, row, 'HuTao', '')).toMatchObject({
    weapon: { key: 'DragonsBane', refinement: 5 },
    sets: [['CrimsonWitchOfFlames', 4]],
  })
  const rolls = await searchMainRolls({
    database,
    openTeamId: '',
    kqmTab: false,
    main: 'HuTao',
    library: libraryOf(entry(HU_TAO, TEXT)),
    ...testNames(),
  })
  // (40 / 3.31 + 60 / 6.62 = 21.2 and the Energy Recharge she needs)
  console.info('main rolls', rolls)
  expect(rolls!.raw).toBeGreaterThan(20)
  expect(rolls!.raw).toBeLessThan(33)
})

it('with a member built of the free pieces: saved as a build of its own, nothing equipped', async () => {
  const owned = (db: ArtCharDatabase) =>
    db.arts.values.map((a) => a.location).filter((l) => l === 'Xingqiu').length
  const { database, teamId, row } = await searchAndSave(
    HU_TAO,
    TEXT,
    ['HuTao', 'Yelan', 'Zhongli'],
    false,
    (db) => {
      db.chars.getWithInitWeapon('Xingqiu')
      db.weapons.new({
        key: 'SacrificialSword',
        level: 90,
        ascension: 6,
        refinement: 5,
        location: '',
        lock: false,
      })
      for (const slotKey of allArtifactSlotKeys)
        for (const enerRech_ of [5.2, 11])
          db.arts.new({
            setKey: 'EmblemOfSeveredFate',
            slotKey,
            level: 20,
            rarity: 5,
            mainStatKey:
              slotKey === 'flower'
                ? 'hp'
                : slotKey === 'plume'
                  ? 'atk'
                  : 'atk_',
            location: '',
            lock: false,
            substats: [
              { key: 'critRate_', value: 7 },
              { key: 'enerRech_', value: enerRech_ },
            ],
          })
    },
    undefined,
    [],
    ['Xingqiu']
  )
  expect(row.sources.Xingqiu).toMatchObject({ kind: 'own', from: 'free' })
  const member = teamOptMembers(database, teamId).find(
    (m) => m.characterKey === 'Xingqiu'
  )!
  expect(member.loadoutDatum.buildType).toBe('real')
  expect(database.weapons.get(member.weaponId)?.key).toBe('SacrificialSword')
  expect(Object.values(member.artifactIds).filter((id) => id)).toHaveLength(5)
  expect(owned(database)).toBe(0)
})

it('with three TC members', async () => {
  await searchAndSave(HU_TAO, TEXT, ['HuTao'])
})

it('with constellations chosen, of characters not owned and of an owned one, which keeps its own', async () => {
  const { database, row } = await searchAndSave(
    HU_TAO,
    TEXT,
    ['HuTao'],
    false,
    (database) => {
      database.chars.getWithInitWeapon('Xingqiu')
      database.chars.set('Xingqiu', { constellation: 3 })
    },
    { Yelan: 2, Xingqiu: 4, Zhongli: 1 }
  )
  expect(row.result.constellations).toMatchObject({
    Yelan: 2,
    Xingqiu: 4,
    Zhongli: 1,
  })
  expect(database.chars.get('Yelan')!.constellation).toBe(2)
  expect(database.chars.get('Xingqiu')!.constellation).toBe(3)
})

it('with nobody built, from KQM Theorycrafting, on its enemy, buffs and switches', async () => {
  await searchAndSave(HU_TAO, TEXT, [], true, (database, teamId) =>
    database.teams.set(teamId, (team) => {
      team.teamOpt!.kqm = {
        ...team.teamOpt!.kqm!,
        refinement4: 5,
        refinement5: 1,
        attacks: {},
        talents: 9,
        enemy: {
          enemyOverride: {
            ...team.enemyOverride,
            enemyLevel: 110,
            pyro_enemyRes_: 70,
          },
        },
        bonusStats: { team: { atk_: 20 }, HuTao: { eleMas: 100 } },
        passives: { HuTao: { StaffOfHoma: { RecklessCinnabar: '' } } },
      }
    })
  )
})

it('with real builds only', async () => {
  await searchAndSave(HU_TAO, TEXT, HU_TAO)
})

it('with random hits and three TC members', async () => {
  await searchAndSave(WANDERER, WANDERER_TEXT, ['Wanderer'])
})

describe('the open team’s own written rotation', () => {
  /** What the KQM tab shows once run on the saved team: it has no figure of its own before */
  async function shownOnKqm(database: ArtCharDatabase, teamId: string) {
    const { gender, i18n } = testNames()
    const teamOpt = tabTeamOpt(database, teamId, true)
    const player = kqmBackgroundReplayOf(
      database,
      gender,
      i18n,
      teamId,
      teamOpt
    )!
    try {
      const { after, played } = (await optimizeTeamKqm({
        database,
        teamId,
        gender,
        teamOpt,
        replay: player.replay,
      }))!
      return after.total / played!.rotationTime!
    } finally {
      player.close()
    }
  }

  it.each([
    [false, 'calculator'],
    [true, 'calculator'],
    [false, 'manual'],
    [true, 'manual'],
  ] as const)('from its tab (KQM Theorycrafting: %s), a Burst set by hand to one rotation in three, Energy Recharge: %s', async (kqm, energySource) => {
    const { database, team } = testDatabase()
    // (a KQM run gives everyone a TC build)
    if (!kqm) for (const k of HU_TAO.slice(0, 3)) built(database, k)
    const openTeamId = team(HU_TAO)
    for (const id of [openTeamId, kqmRotationId(openTeamId)])
      database.teams.setRotationField(id, 'Text', TEXT)
    const calculator = automaticEnergyCalculator(
      HU_TAO,
      undefined,
      25,
      'HuTao',
      {},
      undefined
    )
    const search = async (burstEvery: number) => {
      Object.assign(calculator.members.Yelan!, {
        burstEvery,
        edited: ['burstEvery'],
      })
      const energy = { energySource, energyCalculator: calculator }
      database.teams.set(openTeamId, (t) => {
        t.teamOpt = initTeamOpt()
        // (the other tab keeps the measured one)
        if (kqm)
          t.teamOpt.kqm = {
            ...deepClone(defaultTeamOptKqm),
            attacks: {},
            ...deepClone(energy),
          }
        else Object.assign(t.teamOpt, deepClone(energy))
      })
      const { rows } = await findBestTeams({
        database,
        openTeamId,
        kqmTab: kqm,
        main: 'HuTao',
        pool: HU_TAO.slice(1),
        locked: HU_TAO.slice(1),
        standard: kqmStandardOf({ rolls: 28 }),
        rollKey: 'custom:28',
        library: libraryOf(),
        ...testNames(),
      })
      return rows[0]!
    }
    const row = await search(3)
    expect(row.rotation.kind).toBe('written')
    expect(row.current).toBe(true)
    const teamId = await saveBestTeam(database, row, {
      name: 'Saved',
      openTeamId,
      kqm,
      ...testNames(),
    })
    const ratio =
      (kqm ? await shownOnKqm(database, teamId) : shown(database, teamId)) /
      row.dps
    console.info('written', kqm, energySource, row.dps, ratio)
    expect(ratio).toBeCloseTo(1, 3)
    // (the cadence counts: at every rotation it is another figure; with manual it is not played)
    const everyBurst = Math.abs((await search(1)).dps / row.dps - 1)
    if (energySource === 'calculator') expect(everyBurst).toBeGreaterThan(0.01)
    else expect(everyBurst).toBeLessThan(1e-9)
  })
})
