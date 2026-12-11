import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  teamOptMembers,
  writtenKqmReplay,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { optimizeTeamKqm } from '../kqm'

describe('KQM all-sets Flins team regression (slow)', () => {
  it('picks Night of the Skys Unveiling for Flins and Silken Moons Serenade for Columbina with all sets allowed', async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const roster: CharacterKey[] = ['Flins', 'Ineffa', 'Columbina', 'Sucrose']
    const constellations: Partial<Record<CharacterKey, number>> = {
      Flins: 1,
      Ineffa: 0,
      Columbina: 0,
      Sucrose: 6,
    }
    for (const key of roster) {
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: constellations[key] ?? 0,
      })
    }
    const ids = roster.map((k) => database.teamChars.new(k))
    const teamId = database.teams.new({
      loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
    })
    const allowedWeapons: WeaponKey[] = [
      'CalamityQueller',
      'FracturedHalo',
      'SacrificialJade',
      'WanderingEvenstar',
    ]
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      kqm: {
        refinement5: 1,
        refinement4: 5,
        weaponList: 2,
        constellations,
        memberStandards: {
          Flins: 'great',
          Ineffa: 'great',
          Columbina: 'great',
        },
        energyRecharge: {
          Flins: 141,
          Ineffa: 105.3,
          Columbina: 131.9,
          Sucrose: 100,
        },
        excludedSets: [],
        excludedWeapons: allWeaponKeys.filter(
          (k) => !allowedWeapons.includes(k)
        ),
        excludedWeaponMembers: {
          FracturedHalo: ['Flins'],
        },
      },
    }
    const members = teamOptMembers(database, teamId)
    const replay = writtenKqmReplay({
      database,
      teamId,
      members,
      gender: 'F',
      names: members.map(({ characterKey }) => ({
        characterKey,
        name: characterKey,
      })),
      teamOpt,
      text: 'Ineffa E Q? -> Columbina E Q? -> Sucrose E D -> Flins E N1 E Q N4 D N3 E Q N4 D N3 E Q N3',
      opener: '',
      timing: { edits: {} },
      frameData: {},
    })
    const result = await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      replay,
    })
    expect(result).toBeTruthy()
    expect(result!.builds.Flins?.sets).toEqual({ NightOfTheSkysUnveiling: 4 })
    expect(result!.builds.Sucrose?.sets).toEqual({ ViridescentVenerer: 4 })
    const supportSets = [
      result!.builds.Columbina?.sets,
      result!.builds.Ineffa?.sets,
    ]
    expect(supportSets).toContainEqual({ SilkenMoonsSerenade: 4 })
    expect(result!.after.unmet).toEqual({})
  }, 180_000)
})
