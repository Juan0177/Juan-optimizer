import {
  createTestDBStorage,
  SandboxStorage,
} from '@genshin-optimizer/common/database'
import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import {
  defaultCharacterAscension,
  defaultCharacterLevel,
  defaultTalentLevel,
  defaultWeaponAscension,
  defaultWeaponLevel,
  weaponMaxAscension,
  weaponMaxLevel,
} from '@genshin-optimizer/gi/consts'
import type { IArtifact } from '@genshin-optimizer/gi/good'
import { allStats } from '@genshin-optimizer/gi/stats'
import { ArtCharDatabase } from '../ArtCharDatabase'
import { buildTcPieces, initCharTC } from './BuildTcDataManager'
import type { LoadoutDatum } from './Team'
import { defLoadoutExportSetting } from './Team'

describe('BuildTcDataManager', () => {
  let database: ArtCharDatabase
  let buildTcs: ArtCharDatabase['buildTcs']

  beforeEach(() => {
    const dbStorage = createTestDBStorage('go')
    database = new ArtCharDatabase(1, dbStorage)
    buildTcs = database.buildTcs
  })

  it('should clamp Build(TC) weapon level/ascension by rarity', () => {
    const base = initCharTC('Bennett', 'DullBlade')
    const result = buildTcs['validate']({
      ...base,
      weapon: {
        ...base.weapon,
        level: defaultWeaponLevel,
        ascension: defaultWeaponAscension,
      },
    })

    const rarity = allStats.weapon.data.DullBlade.rarity
    expect(result?.weapon.level).toBe(weaponMaxLevel[rarity])
    expect(result?.weapon.ascension).toBe(weaponMaxAscension[rarity])
  })

  it('should default Build(TC) character to optimizer-friendly values', () => {
    const base = initCharTC('Bennett', 'DullBlade')
    const result = buildTcs['validate']({
      ...base,
      character: {},
    })

    expect(result?.character?.level).toBe(defaultCharacterLevel)
    expect(result?.character?.ascension).toBe(defaultCharacterAscension)
    expect(result?.character?.talent).toEqual({
      auto: defaultTalentLevel,
      skill: defaultTalentLevel,
      burst: defaultTalentLevel,
    })
  })
})

describe('a theorycraft build’s own levels, set aside', () => {
  const own = {
    level: 90,
    ascension: 6,
    constellation: 3,
    talent: { auto: 6, skill: 9, burst: 10 },
  } as const
  const reloaded = (kept: unknown) => {
    const storage = new SandboxStorage()
    const database = new ArtCharDatabase(1, storage)
    const id = database.buildTcs.new({
      ...initCharTC('Bennett', 'DullBlade'),
      character: undefined,
      keptCharacter: kept as never,
    })
    return new ArtCharDatabase(1, storage).buildTcs.get(id)!
  }

  it('are kept while it is played at its character’s', () => {
    expect(reloaded(own)).toMatchObject({ keptCharacter: own })
    expect(reloaded(own).character).toBeUndefined()
  })

  it('are left out when they cannot be read, the build itself kept', () => {
    expect(reloaded('C3').keptCharacter).toBeUndefined()
    expect(reloaded('C3').weapon.key).toBe('DullBlade')
  })
})

describe('a theorycraft build made from artifacts', () => {
  const piece = (
    slotKey: IArtifact['slotKey'],
    mainStatKey: IArtifact['mainStatKey'],
    substats: [SubstatKey, number][],
    setKey: IArtifact['setKey'] = 'BlizzardStrayer'
  ): IArtifact => ({
    setKey,
    slotKey,
    level: 20,
    rarity: 5,
    mainStatKey,
    location: 'Ganyu',
    lock: false,
    substats: substats.map(([key, value]) => ({ key, value })),
  })
  const pieces = [
    piece('flower', 'hp', [
      ['critRate_', 10.5],
      ['critDMG_', 7.8],
      ['atk_', 5.8],
      ['eleMas', 23],
    ]),
    piece('plume', 'atk', [
      ['critRate_', 3.9],
      ['critDMG_', 21],
      ['atk_', 9.9],
      ['def', 19],
    ]),
    piece('sands', 'atk_', [
      ['critRate_', 7],
      ['critDMG_', 14],
      ['hp', 299],
      ['enerRech_', 11],
    ]),
    piece(
      'goblet',
      'cryo_dmg_',
      [
        ['critRate_', 3.5],
        ['critDMG_', 5.4],
        ['atk', 33],
        ['hp_', 14.6],
      ],
      'GladiatorsFinale'
    ),
    piece('circlet', 'critDMG_', [
      ['critRate_', 10.1],
      ['atk_', 4.7],
      ['atk', 14],
      ['def_', 7.3],
    ]),
  ]
  const setup = (made = pieces) => {
    const database = new ArtCharDatabase(1, createTestDBStorage('go'))
    const ids = made.map((art) => database.arts.new(art))
    const id = database.buildTcs.newFromBuild(
      'Ganyu',
      undefined,
      ids.map((artId) => database.arts.get(artId))
    )!
    return { database, id, build: () => database.buildTcs.get(id)! }
  }
  const own = Object.fromEntries(
    pieces.map(({ slotKey, setKey, substats }) => [
      slotKey,
      { setKey, substats },
    ])
  )

  it('keeps each one’s own substats and set', () => {
    const { build } = setup()
    expect(buildTcPieces(build().artifact)).toEqual(own)
    expect(build().artifact.sets).toEqual({ BlizzardStrayer: 4 })
  })

  it('keeps a piece with fewer than four substats', () => {
    const [flower, ...others] = pieces
    const low = { ...flower, level: 0, substats: flower.substats.slice(1) }
    const { build } = setup([low, ...others])
    expect(buildTcPieces(build().artifact)).toEqual({
      ...own,
      flower: { setKey: low.setKey, substats: low.substats },
    })
  })

  it('keeps them in a team’s export and its import', () => {
    const { database } = setup()
    const teamCharId = database.teamChars.new('Ganyu')
    const teamId = database.teams.new({
      loadoutData: [{ teamCharId } as LoadoutDatum],
    })
    const exported = database.teams.export(teamId, [
      { ...defLoadoutExportSetting(), convertEquipped: true },
    ])
    const imported = database.teams.import(JSON.parse(JSON.stringify(exported)))
    const { buildType, buildTcId } =
      database.teams.get(imported)!.loadoutData[0]!
    expect(buildType).toBe('tc')
    expect(buildTcPieces(database.buildTcs.get(buildTcId)!.artifact)).toEqual(
      own
    )
  })

  it('has none once the build’s substats are edited, and again when put back', () => {
    const { database, id, build } = setup()
    const { critRate_ } = build().artifact.substats.stats
    const setCritRate = (value: number) =>
      database.buildTcs.set(id, (buildTc) => {
        buildTc.artifact.substats.stats.critRate_ = value
      })
    setCritRate(critRate_! + 3.9)
    expect(buildTcPieces(build().artifact)).toBeUndefined()
    setCritRate(critRate_!)
    expect(buildTcPieces(build().artifact)).toEqual(own)
  })

  it('leaves their sets out once the build’s sets are changed', () => {
    const { database, id, build } = setup()
    database.buildTcs.set(id, (buildTc) => {
      buildTc.artifact.sets = { EmblemOfSeveredFate: 4 }
    })
    expect(buildTcPieces(build().artifact)?.flower).toEqual({
      substats: own['flower'].substats,
    })
  })

  it('has none for a build that came with the sum only, and drops what it cannot read', () => {
    const { database, id, build } = setup()
    const { slots, ...rest } = structuredClone(build().artifact)
    const without = Object.fromEntries(
      Object.entries(slots).map(([key, { piece: _, ...slot }]) => [key, slot])
    )
    const older = database.buildTcs.new({
      ...build(),
      artifact: { ...rest, slots: without } as never,
    })
    expect(
      buildTcPieces(database.buildTcs.get(older)!.artifact)
    ).toBeUndefined()
    database.buildTcs.set(id, (buildTc) => {
      buildTc.artifact.slots.flower.piece = { setKey: 'NoSuchSet' } as never
    })
    expect(build().artifact.slots.flower).toEqual({
      level: 20,
      rarity: 5,
      statKey: 'hp',
    })
    expect(buildTcPieces(build().artifact)).toBeUndefined()
  })
})
