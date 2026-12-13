import { SandboxStorage } from '@genshin-optimizer/common/database'
import type {
  ArtifactSlotKey,
  CharacterKey,
  MainStatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type {
  ICachedArtifact,
  LoadoutDatum,
  TeamOpt,
  TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { evaluateNodes, evaluateTeamRotation } from '../evaluate'
import { memberRotationTarget, teamOptCurrentSettings } from '../memberTarget'

const fischl: CharacterKey = 'Fischl'
const xiangling: CharacterKey = 'Xiangling'

/** Two members, each with a build of the given sands main stat (the rest HP/ATK and fillers) */
function team(sands: Record<string, MainStatKey>) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const roster: { key: CharacterKey; weapon: WeaponKey }[] = [
    { key: fischl, weapon: 'TheStringless' },
    { key: xiangling, weapon: 'DragonsBane' },
  ]
  const teamCharIds: Partial<Record<CharacterKey, string>> = {}
  for (const { key, weapon } of roster) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 1, skill: 1, burst: 1 },
      constellation: 0,
    })
    database.weapons.new({
      key: weapon,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: charKeyToLocCharKey(key),
      lock: false,
    })
    teamCharIds[key] = database.teamChars.new(key, {})
    const pieces: [ArtifactSlotKey, MainStatKey][] = [
      ['flower', 'hp'],
      ['plume', 'atk'],
      ['sands', sands[key] ?? 'hp_'],
    ]
    for (const [slotKey, mainStatKey] of pieces)
      database.arts.new({
        setKey: 'GladiatorsFinale',
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey,
        location: charKeyToLocCharKey(key),
        lock: false,
        substats: [
          { key: 'def', value: 23 },
          { key: 'def_', value: 7.3 },
          { key: 'critRate_', value: 3.9 },
          { key: 'enerRech_', value: 5.2 },
        ],
      })
  }
  const teamId = database.teams.new({
    loadoutData: roster.map(({ key }) => ({
      teamCharId: teamCharIds[key],
    })) as LoadoutDatum[],
    enemyOverride: { enemyLevel: 100 },
  } as never)
  return { database, teamId, teamCharIds }
}

const hits = (path: string[], count: number): TeamOptAttack => ({
  path,
  hits: count,
  hitMode: 'avgHit',
})

const rotation = (): TeamOpt => ({
  ...initTeamOpt(),
  attacks: {
    [fischl]: [hits(['reaction', 'overloaded'], 4), hits(['skill', 'oz'], 10)],
    [xiangling]: [hits(['reaction', 'overloaded'], 3)],
  },
})

const artsOf = (database: ArtCharDatabase, characterKey: CharacterKey) =>
  database.arts.values.filter(
    (a) => a.location === charKeyToLocCharKey(characterKey)
  ) as ICachedArtifact[]

describe('memberRotationTarget', () => {
  it('is the team evaluation with the member wearing its current build', () => {
    const { database, teamId } = team({ [fischl]: 'eleMas' })
    const teamOpt = rotation()
    const evaluation = evaluateTeamRotation(
      database,
      teamId,
      'F',
      teamOptCurrentSettings(database, teamId, teamOpt)
    )!
    expect(evaluation.total).toBeGreaterThan(0)
    for (const characterKey of [fischl, xiangling]) {
      const target = memberRotationTarget(
        database,
        teamId,
        'F',
        characterKey,
        teamOpt
      )!
      const [team, member] = evaluateNodes(
        [target.team, target.member],
        artsOf(database, characterKey),
        0
      )
      expect(team / evaluation.total - 1).toBeCloseTo(0, 9)
      expect(member / evaluation.members[characterKey]! - 1).toBeCloseTo(0, 9)
    }
  })

  it("moves with the member's artifacts only through the member's hits", () => {
    const { database, teamId } = team({})
    const target = memberRotationTarget(
      database,
      teamId,
      'F',
      fischl,
      rotation()
    )!
    const own = artsOf(database, fischl)
    const withEm = own.map((a) =>
      a.slotKey === 'sands'
        ? ({ ...a, mainStatKey: 'eleMas' } as ICachedArtifact)
        : a
    )
    const [team0, member0] = evaluateNodes([target.team, target.member], own, 0)
    const [team1, member1] = evaluateNodes(
      [target.team, target.member],
      withEm,
      0
    )
    // (more EM: Fischl's Overloaded hits deal more, Xiangling's stay the same)
    expect(member1).toBeGreaterThan(member0)
    expect(team1 - member1).toBeCloseTo(team0 - member0, 6)
  })

  it("keeps the member's own requirements only", () => {
    const { database, teamId, teamCharIds } = team({})
    for (const [characterKey, min] of [
      [fischl, 120],
      [xiangling, 180],
    ] as const)
      database.optConfigs.set(
        database.teamChars.get(teamCharIds[characterKey]!)!.optConfigId,
        {
          statFilters: {
            '["basic","enerRech_"]': [{ value: min, disabled: false }],
          },
        }
      )
    const target = memberRotationTarget(
      database,
      teamId,
      'F',
      fischl,
      rotation()
    )!
    expect(target.constraints).toHaveLength(1)
    expect(target.constraints[0].path).toEqual(['basic', 'enerRech_'])
    expect(target.constraints[0].min).toBeCloseTo(1.2, 9)
    const arts = artsOf(database, fischl)
    const [er] = evaluateNodes([target.constraints[0].value], arts, 0)
    // (100% base, The Stringless has none: the pieces' substats)
    const substats = arts.flatMap((a) => a.substats)
    expect(er).toBeCloseTo(
      1 +
        substats
          .filter((sub) => sub.key === 'enerRech_')
          .reduce((n, sub) => n + sub.accurateValue / 100, 0),
      9
    )
  })

  it("follows Team optimize's switch for the members' own bonus stats", () => {
    const { database, teamId } = team({})
    expect(
      teamOptCurrentSettings(database, teamId, rotation()).ownBonusStats
    ).toBe(true)
    expect(
      teamOptCurrentSettings(database, teamId, {
        ...rotation(),
        extraBuffsOff: true,
      }).ownBonusStats
    ).toBe(false)
  })
})
