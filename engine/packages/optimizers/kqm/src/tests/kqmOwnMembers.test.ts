import { SandboxStorage } from '@genshin-optimizer/common/database'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import {
  evaluateTeamNodes,
  evaluateTeamRotation,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import type * as Team from '@genshin-optimizer/engine/team'
import type { KqmPlayed, KqmReplayInput } from '@genshin-optimizer/engine/team'
import {
  databaseSnapshot,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { compareTeamKqm, optimizeTeamKqm } from '../kqm'
import { kqmRollCounts } from '../kqmArtifacts'
import { kqmOwnBuild, kqmOwnGear, kqmOwnOverrides } from '../kqmOwnMembers'
import { kqmTeamOverrides } from '../kqmTeam'
import type { KqmBuild } from '../kqmTypes'
import { setup as bareSetup, run } from './kqmTestTeam'

const ayaka: CharacterKey = 'KamisatoAyaka'
const shenhe: CharacterKey = 'Shenhe'
const support: CharacterKey = 'KukiShinobu'

const MAINS: MainStatKey[] = ['hp', 'atk', 'atk_', 'cryo_dmg_', 'critDMG_']
const SUBSTATS: [SubstatKey, number][] = [
  ['critRate_', 7.8],
  ['def_', 13.1],
  ['eleMas', 37],
  ['enerRech_', 5.8],
]

/** Five level-20 5★ pieces, the last of another set when `off` is given */
function equip(
  database: ArtCharDatabase,
  key: CharacterKey,
  set: ArtifactSetKey,
  off: ArtifactSetKey = set
) {
  allArtifactSlotKeys.forEach((slotKey, i) =>
    database.arts.new({
      setKey: slotKey === 'circlet' ? off : set,
      slotKey,
      level: 20,
      rarity: 5,
      mainStatKey: MAINS[i],
      location: charKeyToLocCharKey(key),
      lock: false,
      substats: SUBSTATS.map(([key, value]) => ({ key, value })),
    })
  )
  const worn = Object.values(database.chars.get(key)!.equippedArtifacts)
  if (worn.filter(Boolean).length !== 5)
    throw new Error(`${key} wears ${worn.filter(Boolean).length} artifacts`)
}

/** `kqmTestTeam`'s team with real builds: talents 9, a level 80 weapon, a weapon switch set */
function setup() {
  const team = bareSetup()
  const { database, ayakaId, shenheId } = team
  equip(database, ayaka, 'BlizzardStrayer', 'GladiatorsFinale')
  equip(database, shenhe, 'NoblesseOblige')
  const weaponId = database.chars.get(shenhe)!.equippedWeapon
  database.weapons.set(weaponId, { level: 80, ascension: 6 })
  database.chars.set(shenhe, { constellation: 2 })
  database.teamChars.set(ayakaId, (teamChar) => {
    teamChar.conditional = {
      ...teamChar.conditional,
      MistsplitterReforged: { MistsplittersEmblem: '1' },
    }
    teamChar.bonusStats = { critDMG_: 20 }
  })
  database.teamChars.set(shenheId, (teamChar) => {
    teamChar.bonusStats = { atk: 100 }
  })
  return team
}

/** Kuki Shinobu beside Ayaka, her only attack a Hyperbloom: Elemental Mastery alone counts */
function oneStatTeam() {
  const team = setup()
  const { database, ayakaId, teamOpt } = team
  database.chars.set(support, {
    key: support,
    level: 90,
    ascension: 6,
    talent: { auto: 9, skill: 9, burst: 9 },
    constellation: 0,
  })
  const supportId = database.teamChars.new(support)
  const teamId = database.teams.new({
    loadoutData: [
      { teamCharId: ayakaId },
      { teamCharId: supportId },
    ] as LoadoutDatum[],
  })
  teamOpt.attacks = {
    [support]: [
      { path: ['reaction', 'hyperbloom'], hits: 2, hitMode: 'avgHit' },
    ],
  }
  teamOpt.kqm = {
    ...teamOpt.kqm!,
    energyRecharge: { [ayaka]: 100, [support]: 100 },
    standard: { rolls: 28 },
  }
  return { ...team, teamId, support }
}

/**
 * KQM loaded anew with the team calculations made apart counted; other files in the worker may
 * have loaded it with the real one
 */
async function countedKqm() {
  const calculations = vi.fn()
  vi.resetModules()
  vi.doMock('@genshin-optimizer/engine/team', async (orig) => {
    const team = (await orig()) as typeof Team
    return {
      ...team,
      teamRotationNodes: (
        ...args: Parameters<typeof Team.teamRotationNodes>
      ) => {
        calculations()
        return team.teamRotationNodes(...args)
      },
      // (since Stellar 1.115.1 the finished team's figures are built in slices)
      teamRotationNodesAsync: (
        ...args: Parameters<typeof Team.teamRotationNodesAsync>
      ) => {
        calculations()
        return team.teamRotationNodesAsync(...args)
      },
    }
  })
  const { optimizeTeamKqm } = await import('../kqm.js')
  vi.doUnmock('@genshin-optimizer/engine/team')
  return { optimizeTeamKqm, calculations }
}

const wantedRolls = (build: KqmBuild) =>
  Object.values(kqmRollCounts(build)!.wanted).reduce((a, b) => a + b, 0)

describe('KQM with members that keep their own build', () => {
  afterAll(() => vi.resetModules())

  let team = setup()
  let { database, teamId, teamOpt } = team
  beforeEach(() => {
    team = setup()
    ;({ database, teamId, teamOpt } = team)
  })
  const teamOptimize = () =>
    evaluateTeamRotation(
      database,
      teamId,
      'F',
      teamOptCurrentSettings(database, teamId, teamOpt)
    )!

  it('a team of own builds gives Team optimize’s damage for the same attacks', async () => {
    const result = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      own: [ayaka, shenhe],
    })
    const expected = teamOptimize()
    expect(expected.total).toBeGreaterThan(0)
    expect(result!.after.total / expected.total).toBeCloseTo(1, 6)
    for (const ck of [ayaka, shenhe])
      expect(
        result!.after.members[ck]! / expected.members[ck]!,
        ck
      ).toBeCloseTo(1, 6)
    expect(result!.own).toEqual([ayaka, shenhe])
    expect(result!.rankings).toEqual({})
    expect(result!.rounds).toBe(0)
    expect(result!.constellations).toEqual({ [ayaka]: 0, [shenhe]: 2 })
  })

  it('keeps that damage with KQM’s own switches set up, and with the extra buffs off', async () => {
    teamOpt.kqm = {
      ...teamOpt.kqm!,
      teamConditional: { resonance: {}, reaction: {} },
      passives: {
        [ayaka]: { MistsplitterReforged: { MistsplittersEmblem: '3' } },
      },
    }
    for (const extraBuffsOff of [false, true]) {
      teamOpt.extraBuffsOff = extraBuffsOff
      teamOpt.bonusStats = { team: { atk_: 20 } }
      const result = await optimizeTeamKqm({
        database,
        teamId,
        gender: 'F',
        teamOpt,
        own: [ayaka, shenhe],
      })
      expect(result!.after.total / teamOptimize().total).toBeCloseTo(1, 6)
    }
  })

  it.each([
    '3',
    '',
  ])('a real build ignores a KQM passive %j on a switch it has not saved', async (value) => {
    const { ayakaId } = team
    database.teamChars.set(ayakaId, (teamChar) => {
      teamChar.conditional = { KamisatoAyaka: { afterBurst: 'on' } }
    })
    teamOpt.kqm = {
      ...teamOpt.kqm!,
      passives: {
        [ayaka]: { MistsplitterReforged: { MistsplittersEmblem: value } },
      },
    }
    const result = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      own: [ayaka, shenhe],
    })
    const expected = teamOptimize()
    expect(result!.after.total / expected.total).toBeCloseTo(1, 6)
    // and a page reads the result the same
    const { attacks } = teamOpt
    const overrides = kqmTeamOverrides(database, teamId, teamOpt, result!)
    const nodes = teamRotationNodes(database, teamId, 'F', {
      ...overrides,
      arts: overrides.arts!,
      attacks,
    })!
    const shown = evaluateTeamNodes(database, teamId, attacks, nodes)
    expect(shown.total / expected.total).toBeCloseTo(1, 6)
  })

  it('an own member keeps its gear while the other gets a TC build of the standard', async () => {
    teamOpt.kqm = { ...teamOpt.kqm!, standard: { rolls: 28 } }
    const result = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      own: [ayaka],
      maxRounds: 2,
    })
    expect(result!.builds[ayaka]).toEqual(kqmOwnBuild(database, teamId, ayaka))
    const wanted = wantedRolls(result!.builds[shenhe]!)
    expect(wanted).toBeLessThanOrEqual(28)
    expect(wanted).toBeGreaterThanOrEqual(10)
    expect(result!.rankings[ayaka]).toBeUndefined()
    expect(result!.rankings[shenhe]!.weapons.length).toBeGreaterThan(1)

    // the damage the search ranked by is the damage of the finished team
    const best = result!.rankings[shenhe]!.weapons[0]
    expect(best.total / result!.after.total).toBeCloseTo(1, 6)
    // and a page reads the result's own member with its own build
    const shown = kqmTeamOverrides(database, teamId, teamOpt, result!)
    expect(shown.arts![ayaka]).toBeUndefined()
    expect(shown.weapons![ayaka]).toBeUndefined()
    expect(shown.characters![ayaka]).toBeUndefined()
    const { ownBuild: _build, ...settings } = shown
    expect(settings.bonusStats![ayaka]).toEqual({ critDMG_: 20 })
  })

  it('gives each played attack its own damage: the hits of gear that nobody holds are in neither list', async () => {
    const skill = teamOpt.attacks[shenhe]!
    const played: KqmPlayed = {
      attacks: {
        ...teamOpt.attacks,
        // (a hit of a weapon that Shenhe does not hold, ahead of her own)
        [shenhe]: [
          { path: ['weapon:CrescentPike', 'dmg'], hits: 5, hitMode: 'avgHit' },
          ...skill,
        ],
      },
      rotationTime: 20,
    }
    const result = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      own: [shenhe],
      replay: () => played,
      maxRounds: 1,
    })
    const { after, played: kept } = result!
    expect(kept!.attacks[shenhe]).toEqual(skill)
    expect(after.attacks[shenhe]).toHaveLength(skill.length)
    expect(after.attacks[shenhe]![0]).toBeGreaterThan(0)
    const listed = Object.values(after.attacks).flat() as number[]
    expect(listed.reduce((a, b) => a + b, 0) / after.total).toBeCloseTo(1, 9)
  })

  it('searches beside an own member with the program the problems share', async () => {
    const counted = await countedKqm()
    const result = await counted.optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      own: [ayaka],
      maxRounds: 1,
    })
    expect(result!.rankings[shenhe]!.weapons.length).toBeGreaterThan(1)
    // (the finished team's figures alone: a problem built apart would add one)
    expect(counted.calculations).toHaveBeenCalledTimes(1)
  })

  /** Loadouts as they can be saved, and the weapon and set pieces `kqmOwnGear` reads in them */
  const loadouts = {
    'a whole build': {
      change: () => {},
      key: ayaka,
      weapon: { key: 'MistsplitterReforged', level: 90, refinement: 1 },
      pieces: { BlizzardStrayer: 4, GladiatorsFinale: 1 },
    },
    'two sets, an empty slot, a +12 piece and an R5 weapon': {
      change: () => {
        const { equippedArtifacts, equippedWeapon } = database.chars.get(ayaka)!
        const { sands, goblet, circlet } = equippedArtifacts
        database.arts.set(sands, { setKey: 'GladiatorsFinale' })
        database.arts.set(goblet, { setKey: 'GladiatorsFinale', level: 12 })
        database.arts.set(circlet, { location: '' })
        database.weapons.set(equippedWeapon, { refinement: 5 })
      },
      key: ayaka,
      weapon: { key: 'MistsplitterReforged', level: 90, refinement: 5 },
      pieces: { BlizzardStrayer: 2, GladiatorsFinale: 2 },
    },
    'a TC build': {
      change: () => {
        const { equippedArtifacts, equippedWeapon } =
          database.chars.get(shenhe)!
        // (not what it wears: read from there, the damage would be another)
        const buildTcId = database.buildTcs.newFromBuild(
          shenhe,
          {
            ...database.weapons.get(equippedWeapon)!,
            level: 70,
            ascension: 4,
            refinement: 3,
          },
          [equippedArtifacts.flower, equippedArtifacts.sands].map((id) =>
            database.arts.get(id)
          )
        )!
        database.teams.setLoadoutDatum(teamId, team.shenheId, {
          buildType: 'tc',
          buildTcId,
        })
      },
      key: shenhe,
      weapon: { key: 'CalamityQueller', level: 70, refinement: 3 },
      pieces: { NoblesseOblige: 2 },
    },
  }
  it.each(
    Object.entries(loadouts)
  )('an own member’s gear as data gives the damage of the gear itself: %s', (_, loadout) => {
    const settings = teamOptCurrentSettings(database, teamId, teamOpt)
    const total = (gear: object) =>
      evaluateTeamRotation(database, teamId, 'F', { ...settings, ...gear })!
        .total
    const before = total({})
    loadout.change()
    if (loadout !== loadouts['a whole build'])
      expect(Math.abs(total({}) / before - 1)).toBeGreaterThan(0.001)
    const { arts, weapons } = kqmOwnGear(database, teamId, [ayaka, shenhe])
    const { key, weapon, pieces } = loadout
    expect(weapons[key]).toMatchObject(weapon)
    const sets = Object.entries(arts[key]!['artSet']!) as [
      string,
      { value: number },
    ][]
    expect(
      Object.fromEntries(sets.map(([set, { value }]) => [set, value]))
    ).toEqual(pieces)
    expect(total({ arts, weapons }) / total({})).toBeCloseTo(1, 12)
    // (and the data is what makes it: without it, less)
    expect(total({ arts: { [ayaka]: [], [shenhe]: [] } })).toBeLessThan(
      total({}) * 0.9
    )
  })

  it('a member with one useful stat gets what its pieces hold, without an error', async () => {
    const team = oneStatTeam()
    const result = await optimizeTeamKqm({
      database: team.database,
      teamId: team.teamId,
      gender: 'F',
      teamOpt: team.teamOpt,
      own: [ayaka],
      maxRounds: 2,
    })
    const build = result!.builds[team.support]!
    // (three EM main stats: only the flower and the plume can hold it, a line and 5 upgrades each)
    expect(build.mains).toEqual({
      sands: 'eleMas',
      goblet: 'eleMas',
      circlet: 'eleMas',
    })
    expect(kqmRollCounts(build)!.wanted.eleMas).toBe(12)
    // (the wanted rolls no useful stat can hold sit on one that adds nothing)
    expect(wantedRolls(build)).toBe(28)
  })

  it('an own member under its ER requirement is reported, not refitted, and nothing throws', async () => {
    teamOpt.kqm = {
      ...teamOpt.kqm!,
      energyRecharge: { [ayaka]: 300, [shenhe]: 100 },
    }
    const result = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      own: [ayaka],
      maxRounds: 1,
    })
    expect(result!.energyRecharge[ayaka]!.value).toBeLessThan(300)
    expect(result!.after.unmet[ayaka]?.length).toBeGreaterThan(0)
    expect(result!.builds[ayaka]).toEqual(kqmOwnBuild(database, teamId, ayaka))
  })

  it('the ER calculator’s searches leave a short own member as it is', async () => {
    teamOpt.kqm = {
      ...teamOpt.kqm!,
      energySource: 'calculator',
      energyCalculator: defaultEnergyCalculator([ayaka, shenhe], 20),
      lockedWeapons: {
        [shenhe]: [{ key: 'FavoniusLance' }, { key: 'CalamityQueller' }],
      },
    }
    const result = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      own: [ayaka],
      maxRounds: 2,
    })
    expect(result!.after.unmet[ayaka]?.length).toBeGreaterThan(0)
    expect(result!.builds[ayaka]).toEqual(kqmOwnBuild(database, teamId, ayaka))
  })

  it('plays the rotation with the own member’s gear and constellation from the start', async () => {
    const inputs: KqmReplayInput[] = []
    const replay = (input: KqmReplayInput): KqmPlayed => {
      inputs.push(input)
      return { attacks: teamOpt.attacks, rotationTime: 20 }
    }
    for (const own of [[shenhe], [ayaka, shenhe]]) {
      inputs.length = 0
      const result = await optimizeTeamKqm({
        database,
        teamId,
        gender: 'F',
        teamOpt,
        own,
        maxRounds: 1,
        skipRankings: true,
        replay,
      })
      expect(inputs.length).toBeGreaterThan(0)
      for (const { gear, constellations, overrides } of inputs) {
        expect(gear?.[shenhe]).toMatchObject({
          weapon: 'CalamityQueller',
          refinement: 1,
          sets: { NoblesseOblige: 4 },
        })
        expect(constellations?.[shenhe]).toBe(2)
        expect(overrides.characters?.[shenhe]).toBeUndefined()
      }
      expect(result!.played!.rotationTime).toBe(20)
    }
  })

  it('compares gear beside a member that keeps its build', async () => {
    const args = { database, teamId, gender: 'F' as const, teamOpt }
    const result = await optimizeTeamKqm({
      ...args,
      own: [ayaka],
      maxRounds: 1,
    })
    const { weapon, sets } = result!.builds[shenhe]!
    const compared = await compareTeamKqm({
      ...args,
      result: result!,
      characterKey: shenhe,
      weapon,
      sets,
    })
    expect(compared!.own).toEqual([ayaka])
    expect(compared!.after.total / result!.after.total).toBeCloseTo(1, 6)
  })

  it.each([
    'artifacts',
    'weapon',
    'character',
  ])('compares with the own member’s %s of now, changed since the run', async (changed) => {
    const args = { database, teamId, gender: 'F' as const, teamOpt }
    const result = await optimizeTeamKqm({
      ...args,
      own: [ayaka],
      maxRounds: 1,
    })
    const { equippedArtifacts, equippedWeapon } = database.chars.get(ayaka)!
    if (changed === 'artifacts')
      // (substats alone: the set and main stats already tell its builds apart)
      for (const id of Object.values(equippedArtifacts))
        database.arts.set(id, { substats: [{ key: 'hp', value: 209 }] })
    else if (changed === 'weapon')
      database.weapons.set(equippedWeapon, { level: 20, ascension: 0 })
    else database.chars.set(ayaka, { talent: { auto: 1, skill: 1, burst: 1 } })
    const { weapon, sets } = result!.builds[shenhe]!
    const compared = await compareTeamKqm({
      ...args,
      result: result!,
      characterKey: shenhe,
      weapon,
      sets,
    })
    const { after, builds, rankings } = compared!
    expect(after.total / result!.after.total).toBeLessThan(0.999)
    const same = rankings[shenhe]!.weapons.find(
      (w) => w.weapon.key === builds[shenhe]!.weapon.key
    )!
    expect(same.total / after.total).toBeCloseTo(1, 6)
  })

  it('names the weapon, the set counts of 2 and 4 and the main stats of an own build', () => {
    expect(kqmOwnBuild(database, teamId, ayaka)).toEqual({
      weapon: { key: 'MistsplitterReforged', refinement: 1 },
      sets: { BlizzardStrayer: 4 },
      mains: { sands: 'atk_', goblet: 'cryo_dmg_', circlet: 'critDMG_' },
      rolls: {},
    })
    expect(kqmOwnBuild(database, teamId, shenhe).sets).toEqual({
      NoblesseOblige: 4,
    })
  })

  it('refuses an own member without a weapon', () => {
    // (the database gives every saved build a weapon: one lost behind its back)
    database.teams.getLoadoutWeaponId = () => undefined
    expect(() => kqmOwnBuild(database, teamId, ayaka)).toThrow(
      'KamisatoAyaka has no weapon of its own to keep.'
    )
  })

  it('gives own members alone their loadout’s switches and bonus stats', () => {
    const { conditionalOverrides, extraConditionals, bonusStats } =
      kqmOwnOverrides(database, teamId, [ayaka], teamOpt.attacks)
    expect(conditionalOverrides).toEqual({
      [ayaka]: {
        KamisatoAyaka: { afterBurst: 'on' },
        MistsplitterReforged: { MistsplittersEmblem: '1' },
      },
    })
    expect(Object.keys(extraConditionals!)).toEqual([ayaka])
    expect(bonusStats).toEqual({ [ayaka]: { critDMG_: 20 } })
  })

  it('leaves the database as it was', async () => {
    const before = JSON.stringify(database.storage.entries)
    expect(before.length).toBeGreaterThan(100)
    await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      own: [ayaka],
      maxRounds: 1,
    })
    expect(JSON.stringify(database.storage.entries)).toBe(before)
  })

  it('a worker’s copy of the database holds the own member’s artifacts', () => {
    const { dbIndex, entries } = databaseSnapshot(database, {
      teamId,
      artifacts: 'team',
      omitTeamAttacks: true,
    })
    const copy = new ArtCharDatabase(dbIndex, new SandboxStorage(entries))
    expect(kqmOwnBuild(copy, teamId, ayaka)).toEqual(
      kqmOwnBuild(database, teamId, ayaka)
    )
    expect(kqmOwnBuild(copy, teamId, ayaka).sets).toEqual({
      BlizzardStrayer: 4,
    })
  })

  it('a run with an empty own equals one with no own', async () => {
    expect(await run(database, teamId, teamOpt)).toEqual(
      await optimizeTeamKqm({
        database,
        teamId,
        gender: 'F',
        teamOpt,
        maxRounds: 2,
        own: [],
      })
    )
  })
})
