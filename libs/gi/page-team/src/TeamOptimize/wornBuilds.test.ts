import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  previewEvaluation,
  recalculateTeamOpt,
  teamOptCurrentSettings,
} from '@genshin-optimizer/engine/optimizers/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initCharTC } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { teamRunRotation } from './rotationReplay'
import {
  i18nStub,
  replayTeam,
  withMemoryLocalStorage,
} from './tests/replayTeam'
import { wornBuilds, wornJob } from './wornBuilds'

withMemoryLocalStorage()

const addArtifact = (database: ArtCharDatabase, over: object) =>
  database.arts.new({
    setKey: 'GladiatorsFinale',
    rarity: 5,
    level: 20,
    lock: false,
    location: '',
    substats: [
      { key: 'critRate_', value: 3.9 },
      { key: 'critDMG_', value: 7.8 },
      { key: 'enerRech_', value: 6.5 },
      { key: 'eleMas', value: 23 },
    ],
    ...over,
  } as never)
const addWeapon = (
  database: ArtCharDatabase,
  key: WeaponKey,
  location: CharacterKey | '' = ''
) =>
  database.weapons.new({
    key,
    level: 90,
    ascension: 6,
    refinement: 1,
    location,
    lock: false,
  } as never)

describe('the builds a team has now', () => {
  it('are what each member wears, or the saved build it is on; a theorycraft one is its own', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const keys: CharacterKey[] = ['Diluc', 'Bennett', 'Xiangling']
    for (const key of keys)
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
    const claymore = addWeapon(database, 'WolfsGravestone', 'Diluc')
    const worn = addArtifact(database, {
      slotKey: 'flower',
      mainStatKey: 'hp',
      location: 'Diluc',
    })
    const saved = addArtifact(database, {
      slotKey: 'plume',
      mainStatKey: 'atk',
    })
    const sword = addWeapon(database, 'AquilaFavonia')
    const loadouts: Partial<LoadoutDatum>[] = [
      { buildType: 'equipped' },
      {
        buildType: 'real',
        buildId: database.builds.new({
          name: 'Saved',
          characterKey: 'Bennett',
          weaponId: sword,
          artifactIds: { plume: saved },
        } as never),
      },
      {
        buildType: 'tc',
        buildTcId: database.buildTcs.new(
          initCharTC('Xiangling', 'BlackTassel')
        ),
      },
    ]
    const teamId = database.teams.new({
      name: 'Team',
      loadoutData: keys.map((key, i) => ({
        teamCharId: database.teamChars.new(key),
        ...loadouts[i],
      })) as LoadoutDatum[],
    })
    const { builds, weapons, optimized } = wornBuilds(database, teamId)
    expect(Object.keys(builds)).toEqual(['Diluc', 'Bennett'])
    expect(builds.Diluc?.flower).toBe(worn)
    expect(builds.Bennett?.plume).toBe(saved)
    expect(weapons).toEqual({ Diluc: claymore, Bennett: sword })
    expect(optimized).toEqual([])
  })

  it('do the damage the page shows for them, also where the rotation plays otherwise by now', async () => {
    const { database, teamId, setTeamOpt, apply } = replayTeam(
      ['Sucrose', 'Bennett'],
      'Sucrose E -> Bennett E N1 -> Sucrose'
    )
    addWeapon(database, 'AquilaFavonia', 'Bennett')
    addWeapon(database, 'SacrificialFragments', 'Sucrose')
    apply()
    // (as saved by an older version)
    setTeamOpt((o) => {
      for (const attack of o.attacks.Bennett ?? []) attack.hits *= 2
    })
    const teamOpt = database.teams.get(teamId)!.teamOpt!
    const page = { teamId, gender: 'F' as const, teamOpt }
    const shown = await previewEvaluation(
      database,
      teamId,
      'F',
      teamOptCurrentSettings(database, teamId, teamOpt),
      () => false
    )
    const job = wornJob(database, page)
    const { before, after } = recalculateTeamOpt(database, job, job.refreshFrom)
    expect(after.total).toBeGreaterThan(0)
    expect(after.total).toBeCloseTo(shown!.total, 6)
    expect(after).toEqual(before)
    const replayed = recalculateTeamOpt(
      database,
      {
        ...job,
        rotation: teamRunRotation(database, 'F', i18nStub, teamId),
      },
      job.refreshFrom
    )
    expect(replayed.after.total).toBeLessThan(shown!.total)
  })
})
