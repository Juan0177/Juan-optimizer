import { SandboxStorage } from '@genshin-optimizer/common/database'
import { assumeRotation, teamOptMembers } from '@genshin-optimizer/engine/team'
import type {
  ArtifactSlotKey,
  CharacterKey,
  MainStatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type {
  ICachedArtifact,
  ICachedWeapon,
  LoadoutDatum,
  OptConfig,
  TeamCharacter,
  TeamOpt,
  TeamOptAttack,
} from '@genshin-optimizer/gi/db'
import {
  ArtCharDatabase,
  initTeamOpt,
  teamRotationTargets,
} from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { evaluateNodes, evaluateTeamRotation } from '../evaluate'
import {
  type BareGear,
  memberBareGear,
  memberRotationTarget,
  memberSubstats,
  teamOptCurrentSettings,
} from '../memberTarget'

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
        substats: (
          [
            { key: 'def', value: 23 },
            { key: 'def_', value: 7.3 },
            { key: 'critRate_', value: 3.9 },
            { key: 'enerRech_', value: 5.2 },
          ] as const
        ).filter(({ key }) => key !== mainStatKey),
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
    expect(target.constraints[0].min).toBeCloseTo(1.2, 8)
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

  it('counts the artifacts at their own levels, whatever a run counts them at', () => {
    const { database, teamId } = team({})
    const settings = (assumeMaxMain: boolean) =>
      teamOptCurrentSettings(database, teamId, { ...rotation(), assumeMaxMain })
    expect(settings(true)).toEqual(settings(false))
    expect(settings(true).mainStatAssumptionLevel ?? 0).toBe(0)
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

describe('memberSubstats', () => {
  const crit = ['critRate_', 'critDMG_']
  /** A team whose rotation is Xiangling's Pyronado */
  const nado = (sands: Record<string, MainStatKey> = {}) => {
    const made = team(sands)
    const { database, teamId, teamCharIds } = made
    database.teams.set(teamId, {
      teamOpt: {
        ...initTeamOpt(),
        attacks: { [xiangling]: [hits(['burst', 'dmgNado'], 10)] },
      },
    })
    const set = (key: CharacterKey, config: Partial<OptConfig>) =>
      database.optConfigs.set(
        database.teamChars.get(teamCharIds[key]!)!.optConfigId,
        config
      )
    const read = (key: CharacterKey = xiangling, gear?: BareGear) =>
      memberSubstats(database, teamId, 'F', key, gear)
    return { ...made, set, read }
  }

  const overloaded = ['reaction', 'overloaded']

  it.each([
    ['none', undefined],
    ['its own hits in the rotation', [...teamRotationTargets.member]],
    ['a hit of other stats', overloaded],
    ['a hit it does not have', ['constellation2', 'dmg']],
    ['a custom one without hits', ['custom', '0']],
  ])('has what the team’s damage reads, whatever the member’s own target: %s', (_, optimizationTarget) => {
    const { set, read } = nado()
    set(xiangling, { optimizationTarget })
    expect(read()).toEqual({
      keys: ['atk', 'atk_', ...crit],
      limits: {},
      by: 'team',
    })
  })

  it('has what the member’s own target reads where its stats change no damage of the team', () => {
    const { set, read } = nado()
    // (no hits of its own, and nothing it gives the others)
    const nothing = { keys: [], limits: {}, by: 'team' }
    expect(read(fischl)).toEqual(nothing)
    set(fischl, { optimizationTarget: overloaded })
    expect(read(fischl)).toEqual({ keys: ['eleMas'], limits: {}, by: 'target' })
    set(fischl, { optimizationTarget: [...teamRotationTargets.member] })
    expect(read(fischl)).toEqual(nothing)
  })

  it('has what the member’s own target reads in a team without a rotation', () => {
    const { set, read, database, teamId } = nado()
    database.teams.set(teamId, { teamOpt: initTeamOpt() })
    expect(read()).toBeUndefined()
    set(xiangling, { optimizationTarget: [...teamRotationTargets.member] })
    expect(read()).toBeUndefined()
    set(xiangling, { optimizationTarget: overloaded })
    expect(read()).toEqual({ keys: ['eleMas'], limits: {}, by: 'target' })
    set(xiangling, { optimizationTarget: ['constellation2', 'dmg'] })
    expect(read()).toEqual({ keys: [], limits: {}, by: 'target' })
  })

  it('goes by the rotation assumed for a team that has none', () => {
    const { read, database, teamId } = nado()
    const { attacks } = database.teams.get(teamId)!.teamOpt!
    database.teams.set(teamId, { teamOpt: initTeamOpt() })
    expect(read()).toBeUndefined()
    assumeRotation(database, teamId, { attacks })
    expect(read()).toEqual({
      keys: ['atk', 'atk_', ...crit],
      limits: {},
      by: 'assumed',
    })
    // (its own comes first)
    database.teams.set(teamId, {
      teamOpt: {
        ...initTeamOpt(),
        attacks: { [fischl]: [hits(['reaction', 'overloaded'], 1)] },
      },
    })
    expect(read()).toEqual({ keys: [], limits: {}, by: 'team' })
  })

  it('reads a target as the member’s page shows it: its reaction, and a custom one’s parts', () => {
    const { set, read, database, teamId, teamCharIds } = nado()
    database.teams.set(teamId, { teamOpt: initTeamOpt() })
    set(xiangling, { optimizationTarget: ['burst', 'dmgNado'] })
    expect(read()?.keys).toEqual(['atk', 'atk_', ...crit])
    database.teamChars.set(teamCharIds[xiangling]!, { reaction: 'melt' })
    expect(read()?.keys).toEqual(['atk', 'atk_', 'eleMas', ...crit])
    database.teamChars.set(teamCharIds[xiangling]!, {
      reaction: undefined,
      customMultiTargets: [
        {
          name: 'Burst',
          targets: [
            { weight: 3, path: ['burst', 'dmg1'], hitMode: 'hit' },
            { weight: 2, path: ['reaction', 'overloaded'], hitMode: 'avgHit' },
          ],
        } as TeamCharacter['customMultiTargets'][number],
      ],
    })
    set(xiangling, { optimizationTarget: ['custom', '0'] })
    expect(read()).toEqual({
      keys: ['atk', 'atk_', 'eleMas'],
      limits: {},
      by: 'target',
    })
  })

  it('counts the effects of the sets worn, and of no other', () => {
    const { database, read } = nado()
    expect(read()?.keys).not.toContain('enerRech_')
    const arts = artsOf(database, xiangling)
    for (const { id } of arts)
      database.arts.set(id, { setKey: 'EmblemOfSeveredFate' })
    // (three pieces: not its effect of four)
    expect(read()?.keys).not.toContain('enerRech_')
    database.arts.new({
      ...arts[0],
      setKey: 'EmblemOfSeveredFate',
      slotKey: 'goblet',
      mainStatKey: 'pyro_dmg_',
    })
    expect(read()?.keys).toContain('enerRech_')
  })

  it('can be asked for gear the member does not have', () => {
    const { database, teamId, read } = nado()
    const own = memberBareGear(
      database,
      teamOptMembers(database, teamId).find(
        (m) => m.characterKey === xiangling
      )!
    )
    expect(read(xiangling, own)).toEqual(read())
    expect(
      read(xiangling, { ...own, sets: { EmblemOfSeveredFate: 4 } })?.keys
    ).toContain('enerRech_')
    // (its ATK grows with Energy Recharge)
    const weapon: ICachedWeapon = { ...own.weapon!, key: 'EngulfingLightning' }
    expect(read(xiangling, { ...own, weapon })?.keys).toContain('enerRech_')
  })

  it('counts a stat for a requirement as far as its main stats leave it unmet', () => {
    const er = (sands: MainStatKey, min: number, weapon?: ICachedWeapon) => {
      const { set, read } = nado({ [xiangling]: sands })
      set(xiangling, {
        statFilters: {
          '["basic","enerRech_"]': [{ value: min, disabled: false }],
        },
      })
      const { keys, limits } = read(
        xiangling,
        weapon && {
          weapon,
          sets: {},
          mains: [{ key: sands, rarity: 5, level: 20 }],
        }
      )!
      return keys.includes('enerRech_') && (limits.enerRech_ ?? 'all of it')
    }
    expect(er('atk_', 100)).toBe(false)
    expect(er('atk_', 130)).toBeCloseTo(0.3)
    expect(er('enerRech_', 130)).toBe(false)
    expect(er('enerRech_', 180)).toBeCloseTo(0.8 - 0.518)
    // (its damage reads it too)
    expect(
      er('atk_', 180, {
        id: '',
        key: 'EngulfingLightning',
        level: 90,
        ascension: 6,
        refinement: 1,
        location: '',
        lock: false,
      })
    ).toBe('all of it')
  })
})
