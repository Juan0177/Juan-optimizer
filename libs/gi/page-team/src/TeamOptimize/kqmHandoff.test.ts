// @vitest-environment jsdom
/**
 * KQM theorycrafting hands a 4-piece set to a teammate when the pair wins only together: a set
 * whose effect the team shares and does not stack (Heart of the Furnace, Tenacity of the
 * Millelith) is worth most on whoever keeps it up, but one member's step never moves it (taking
 * it alone doubles it, giving it up alone loses it).
 */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { optimizeTeamKqm } from '@genshin-optimizer/engine/optimizers/kqm'
import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys, allWeaponKeys } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptKqm } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { kqmRotationReplay } from './rotationReplay'

// (the rotation text is read from localStorage, which this environment does not provide)
const stored = new Map<string, string>()
const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => stored.set(k, String(v)),
      removeItem: (k: string) => stored.delete(k),
      clear: () => stored.clear(),
      key: (i: number) => [...stored.keys()][i] ?? null,
      get length() {
        return stored.size
      },
    },
  })
})
afterAll(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original)
})

async function runKqm(
  members: CharacterKey[],
  text: string,
  weapons: WeaponKey[],
  sets: ArtifactSetKey[],
  kqm: TeamOptKqm,
  constellations: Partial<Record<CharacterKey, number>> = {}
) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of members)
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: constellations[key] ?? 0,
    })
  const ids = members.map((k) => database.teamChars.new(k))
  const teamId = database.teams.new({
    loadoutData: ids.map((teamCharId) => ({ teamCharId })) as LoadoutDatum[],
  })
  const teamOpt = initTeamOpt()
  teamOpt.kqm = {
    ...kqm,
    excludedWeapons: allWeaponKeys.filter((k) => !weapons.includes(k)),
    excludedSets: allArtifactSetKeys.filter((k) => !sets.includes(k)),
    weaponList: 2,
  }
  database.teams.setRotationField(`${teamId}_kqm`, 'Text', text)
  const teamMembers = teamOptMembers(database, teamId)
  const replay = kqmRotationReplay({
    database: database as never,
    teamId,
    members: teamMembers,
    gender: 'F',
    names: teamMembers.map(({ characterKey }) => ({
      characterKey,
      name: characterKey,
    })),
    teamOpt,
  })
  const result = await optimizeTeamKqm({
    database,
    teamId,
    gender: 'F',
    teamOpt,
    replay,
  })
  expect(result).toBeTruthy()
  return result!
}

describe('KQM set hand-off', () => {
  it('gives the shared set to the teammate who keeps it up, and the member its own set', async () => {
    const members: CharacterKey[] = [
      'Sandrone',
      'Odette',
      'Anastasya',
      'Danica',
    ]
    const result = await runKqm(
      members,
      'Anastasya E Q -> Odette E E -> Danica E Q -> Sandrone E CA Q E CA E CA',
      [
        'UltimateOverlordsMegaMagicSword',
        'FinaleOfTheDeep',
        'SkywardHarp',
        'FavoniusGreatsword',
      ],
      [
        'DisenchantmentInDeepShadow',
        'TenacityOfTheMillelith',
        'HeartOfTheFurnace',
        'NoblesseOblige',
        'LegacyOfTheFirstChronicle',
      ],
      {
        refinement4: 5,
        refinement5: 1,
        talents: 9,
        energyRecharge: {
          Sandrone: 140,
          Odette: 100,
          Anastasya: 125,
          Danica: 200,
        },
      }
    )
    const sets = Object.fromEntries(
      members.map((k) => [k, Object.keys(result.builds[k]!.sets)])
    )
    // Danica, first on the field after Anastasya's Burst, keeps Tenacity up for the team.
    // (Anastasya's own set: Disenchantment since Danica's Scouring Anchor ends Royal Guard and its
    // party ATK, as the game does; before, the Furnace)
    expect(sets).toMatchObject({
      Danica: ['TenacityOfTheMillelith'],
      Anastasya: ['DisenchantmentInDeepShadow'],
    })
  }, 300_000)

  it('hands the set over with the weapon that makes up its Energy Recharge', async () => {
    // (player report: Silken Moon's stayed on a C1 Flins, whose 140% it met with its 20%;
    // Night of the Sky's on him and Silken Moon's on Ineffa win once he takes an ER weapon)
    const constellations = { Flins: 1, Ineffa: 0, Columbina: 0, Sucrose: 6 }
    const result = await runKqm(
      ['Flins', 'Ineffa', 'Columbina', 'Sucrose'],
      'Ineffa Q -> Columbina E N1 -> Sucrose N2 E Q? -> Flins E E N4 D N3 Q N4 E N4 Q D N4 -> Sucrose N2 CA W8f -> Ineffa E N1 Q -> Columbina E Q -> Sucrose E Q? N2 -> Flins E E N4 D N3 Q N4 E Q N4 D N4 -> Sucrose N2 CA D W8f -> Ineffa',
      [
        'Deathmatch',
        'TamayurateiNoOhanashi',
        'ProspectorsShovel',
        'BalladOfTheFjords',
        'MissiveWindspear',
        'SacrificialJade',
        'BlackmarrowLantern',
      ],
      [
        'SilkenMoonsSerenade',
        'NightOfTheSkysUnveiling',
        'ADayCarvedFromRisingWinds',
        'EmblemOfSeveredFate',
        'GladiatorsFinale',
        'TenacityOfTheMillelith',
        'ViridescentVenerer',
      ],
      {
        refinement4: 5,
        refinement5: 1,
        standard: 'great',
        constellations,
        energyRecharge: {
          Flins: 140,
          Ineffa: 105,
          Columbina: 130,
          Sucrose: 110,
        },
      },
      constellations
    )
    expect(result.builds.Flins?.sets).toEqual({ NightOfTheSkysUnveiling: 4 })
    expect(result.builds.Ineffa?.sets).toEqual({ SilkenMoonsSerenade: 4 })
    expect(result.builds.Flins?.weapon.key).toBe('TamayurateiNoOhanashi')
  }, 600_000)
})
