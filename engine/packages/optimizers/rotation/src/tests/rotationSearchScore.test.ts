import { SandboxStorage } from '@genshin-optimizer/common/database'
import { objKeyMap } from '@genshin-optimizer/common/util'
import {
  defaultEnergyCalculator,
  updateEnergyCalcMember,
} from '@genshin-optimizer/engine/energy'
import { optimizeTeamKqm } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  evaluateTeamRotation,
  teamOptResultGear,
} from '@genshin-optimizer/engine/optimizers/team'
import type { PlayerSkill } from '@genshin-optimizer/engine/sim'
import {
  parseFrameData,
  parseTiming,
  simTeamOf,
  teamOptMembers,
  writtenTeamReplay,
} from '@genshin-optimizer/engine/team'
import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  artSlotMainKeys,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { erCostOf, teamErPrices } from '../rotationSearchEr'
import { kqmRotationSearchSetup } from '../rotationSearchPool'
import { rotationScorer } from '../rotationSearchScore'
import { teamRotationSearchSetup } from '../rotationSearchTeam'

const ayaka: CharacterKey = 'KamisatoAyaka'
const shenhe: CharacterKey = 'Shenhe'

/** Without the last digits: they depend on the order damage was added up in */
const rounded = <T>(score: T): T =>
  JSON.parse(JSON.stringify(score), (_, value) =>
    typeof value === 'number' ? Number(value.toPrecision(12)) : value
  )

describe('a rotation search’s player', () => {
  it('scores the same when what it keeps starts over before every rotation', async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of [ayaka, shenhe])
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
    const teamId = database.teams.new({
      loadoutData: [
        { teamCharId: database.teamChars.new(ayaka) },
        { teamCharId: database.teamChars.new(shenhe) },
      ] as LoadoutDatum[],
    })
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      kqm: { refinement5: 1, refinement4: 5, talents: 10 },
      attacks: {
        [ayaka]: [{ path: ['burst', 'cutting'], hits: 19, hitMode: 'avgHit' }],
        [shenhe]: [{ path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' }],
      },
    }
    const result = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      maxRounds: 2,
    }))!
    const setup = kqmRotationSearchSetup(
      database,
      teamId,
      'F',
      [
        { characterKey: ayaka, name: 'Ayaka' },
        { characterKey: shenhe, name: 'Shenhe' },
      ],
      teamOpt,
      result,
      {
        opener: '',
        timing: parseTiming(null),
        frameData: parseFrameData(null),
      }
    )
    const kept = rotationScorer(database, setup)
    const anew = rotationScorer(database, setup, 0)
    const texts = [
      'Shenhe E Q -> Ayaka E Q N2 CA',
      'Shenhe Q E -> Ayaka Q E N2 CA',
      'Shenhe E Q -> Ayaka E Q N2 CA',
      'Shenhe E -> Ayaka E N2 CA -> Shenhe Q -> Ayaka Q N2',
    ]
    for (const text of texts) {
      const score = kept(text)
      expect(score?.dps).toBeGreaterThan(0)
      expect(rounded(anew(text))).toEqual(rounded(score))
    }

    // (the tab's timing plays every candidate: how it's played, and the swap time its ping sets;
    // counted from the start, so no Burst cooldown wait absorbs it)
    const timed = (timing: Partial<ReturnType<typeof parseTiming>>) =>
      rotationScorer(database, {
        ...setup,
        timing: { ...parseTiming(null), rotations: 1, ...timing },
      })(texts[3])!.time
    const pro = timed({})
    expect(timed({ playerSkill: 'casual' })).toBeGreaterThan(pro)
    expect(timed({ swapFrames: 30, pingMs: 250 })).toBeGreaterThan(pro)
  })

  it('Team optimize’s player counts a rotation as its tab does: played with the members’ own gear and the build’s set and weapon effects, its damage with the build', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const [key, weapon] of [
      [ayaka, 'AmenomaKageuchi'],
      [shenhe, 'Deathmatch'],
    ] as const) {
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
      database.weapons.new({
        key: weapon,
        level: 90,
        ascension: 6,
        refinement: 1,
        location: key,
        lock: false,
      })
    }
    const pieces = (setKey: ArtifactSetKey, location: '' | 'Shenhe') =>
      objKeyMap(allArtifactSlotKeys, (slotKey) =>
        database.arts.new({
          setKey,
          slotKey,
          level: 20,
          rarity: 5,
          mainStatKey: artSlotMainKeys[slotKey][0],
          location,
          lock: false,
          substats: [
            { key: 'critRate_', value: 7.8 },
            { key: 'critDMG_', value: 15.5 },
            { key: 'atk_', value: 5.8 },
          ],
        })
      )
    // (the build's weapon and pieces, not the ones Ayaka has)
    const mistsplitter = database.weapons.get(
      database.weapons.new({
        key: 'MistsplitterReforged',
        level: 90,
        ascension: 6,
        refinement: 1,
        location: '',
        lock: false,
      })
    )!
    const teamId = database.teams.new({
      loadoutData: [
        { teamCharId: database.teamChars.new(ayaka) },
        { teamCharId: database.teamChars.new(shenhe) },
      ] as LoadoutDatum[],
    })
    const teamOpt = initTeamOpt()
    const names = [
      { characterKey: ayaka, name: 'Ayaka' },
      { characterKey: shenhe, name: 'Shenhe' },
    ]
    const saved = {
      opener: '',
      timing: parseTiming(null),
      frameData: parseFrameData(null),
    }
    const overrides = teamOptResultGear(database, teamId, {
      builds: {
        [ayaka]: pieces('BlizzardStrayer', ''),
        [shenhe]: pieces('NoblesseOblige', 'Shenhe'),
      },
      weapons: { [ayaka]: mistsplitter.id },
    })
    expect(overrides.arts[ayaka]).toHaveLength(5)
    const score = rotationScorer(
      database,
      teamRotationSearchSetup(
        database,
        teamId,
        'F',
        names,
        teamOpt,
        overrides,
        {
          [ayaka]: {
            weapon: 'MistsplitterReforged',
            refinement: 1,
            sets: { BlizzardStrayer: 5 },
          },
        },
        saved
      )
    )
    const text = 'Shenhe E Q -> Ayaka E Q N2 CA'
    const members = teamOptMembers(database, teamId)
    const played = writtenTeamReplay({
      database,
      teamId,
      members,
      gender: 'F',
      names,
      teamOpt,
      text,
      ...saved,
    })!({
      gear: {
        [ayaka]: {
          ...simTeamOf(members, database).gear[ayaka],
          candidates: {
            sets: ['BlizzardStrayer'],
            weapons: ['MistsplitterReforged'],
          },
        },
        [shenhe]: {
          ...simTeamOf(members, database).gear[shenhe],
          candidates: { sets: [], weapons: [] },
        },
      },
      overrides: {},
    })
    const total = evaluateTeamRotation(database, teamId, 'F', {
      ...overrides,
      attacks: played.attacks,
    })!.total
    const scored = score(text)!
    expect(scored.time).toBe(played.rotationTime)
    expect(played.exactTime).toBeGreaterThan(0)
    expect(scored.dps).toBeCloseTo(total / played.exactTime!, 6)
    // Offset plays shift swapFrames without corrupting nominal cached results
    const shifted = score(text, { swapOffset: 4 })!
    expect(shifted.dps).toBeGreaterThan(0)
    expect(shifted.time).toBeGreaterThanOrEqual(scored.time)
    expect(score(text)).toEqual(scored)
    // (the build counts: its weapon is not Ayaka's own)
    const own = evaluateTeamRotation(database, teamId, 'F', {
      arts: {},
      attacks: played.attacks,
    })!.total
    expect(total).not.toBeCloseTo(own, 0)
  })

  it('tells what its player leaves out each time for being late', () => {
    const members: CharacterKey[] = ['Bennett', 'HuTao']
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const key of members)
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
    const teamId = database.teams.new({
      loadoutData: members.map((key) => ({
        teamCharId: database.teamChars.new(key),
      })) as LoadoutDatum[],
    })
    const names = members.map((key) => ({ characterKey: key, name: key }))
    const leftOutAt = (playerSkill: PlayerSkill) =>
      rotationScorer(
        database,
        teamRotationSearchSetup(
          database,
          teamId,
          'F',
          names,
          initTeamOpt(),
          { arts: {}, weapons: {} },
          {},
          {
            opener: '',
            timing: { ...parseTiming(null), playerSkill },
            frameData: parseFrameData(null),
          }
        )
      )('Bennett E Q -> HuTao E 9[N2 CA J] -> Bennett W10')!.leftOut
    expect(leftOutAt('pro')).toBeUndefined()
    expect(leftOutAt('casual')).toEqual([24, 25, 26, 27, 28, 29])
  })

  it('respects the team’s saved ER calculator settings (enemy particles and burstEvery) instead of defaults', () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const [key, weapon] of [
      [ayaka, 'AmenomaKageuchi'],
      [shenhe, 'Deathmatch'],
    ] as const) {
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
      database.weapons.new({
        key: weapon,
        level: 90,
        ascension: 6,
        refinement: 1,
        location: key,
        lock: false,
      })
    }
    const teamId = database.teams.new({
      loadoutData: [
        { teamCharId: database.teamChars.new(ayaka) },
        { teamCharId: database.teamChars.new(shenhe) },
      ] as LoadoutDatum[],
    })
    const names = [
      { characterKey: ayaka, name: 'Ayaka' },
      { characterKey: shenhe, name: 'Shenhe' },
    ]
    const saved = {
      opener: '',
      timing: parseTiming(null),
      frameData: parseFrameData(null),
    }
    const text = 'Shenhe E Q -> Ayaka E Q N2 CA'
    const baseScore = rotationScorer(
      database,
      teamRotationSearchSetup(
        database,
        teamId,
        'F',
        names,
        initTeamOpt(),
        { arts: {}, weapons: {} },
        {},
        saved
      )
    )(text)!

    let calc = defaultEnergyCalculator([ayaka, shenhe], 20)
    calc.enemyParticles = 0
    calc = updateEnergyCalcMember(calc, [ayaka, shenhe], shenhe, {
      burstEvery: 0,
    })
    const customTeamOpt: TeamOpt = {
      ...initTeamOpt(),
      energySource: 'calculator',
      energyCalculator: calc,
    }
    const customScore = rotationScorer(
      database,
      teamRotationSearchSetup(
        database,
        teamId,
        'F',
        names,
        customTeamOpt,
        { arts: {}, weapons: {} },
        {},
        saved
      )
    )(text)!

    // Without enemy particles Ayaka needs more ER, and Shenhe skipping Burst drops to 100%
    expect(customScore.er[ayaka]!).toBeGreaterThan(baseScore.er[ayaka]!)
    expect(customScore.er[shenhe]).toBe(100)
  })

  it('prices Team Optimize ER changes from inventory builds, and keeps kept members at what they have', async () => {
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    const weapons: Record<string, string> = {}
    const builds: Record<string, Record<string, string>> = {}
    for (const [key, weapon] of [
      [ayaka, 'AmenomaKageuchi'],
      [shenhe, 'Deathmatch'],
    ] as const) {
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
      weapons[key] = database.weapons.new({
        key: weapon,
        level: 90,
        ascension: 6,
        refinement: 1,
        location: key,
        lock: false,
      })
      builds[key] = {
        flower: database.arts.new({
          setKey: 'BlizzardStrayer',
          slotKey: 'flower',
          level: 20,
          rarity: 5,
          mainStatKey: 'hp',
          location: key,
          lock: false,
          substats: [
            { key: 'critRate_', value: 10 },
            { key: 'critDMG_', value: 20 },
            { key: 'atk_', value: 10 },
            { key: 'enerRech_', value: 15 },
          ],
        }),
        sands: database.arts.new({
          setKey: 'BlizzardStrayer',
          slotKey: 'sands',
          level: 20,
          rarity: 5,
          mainStatKey: 'enerRech_',
          location: key,
          lock: false,
          substats: [
            { key: 'critRate_', value: 10 },
            { key: 'critDMG_', value: 20 },
            { key: 'atk_', value: 10 },
            { key: 'hp_', value: 5 },
          ],
        }),
      }
    }
    const teamId = database.teams.new({
      loadoutData: [
        { teamCharId: database.teamChars.new(ayaka) },
        { teamCharId: database.teamChars.new(shenhe) },
      ] as LoadoutDatum[],
    })
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      rotationTime: 20,
      attacks: {
        [ayaka]: [{ path: ['burst', 'cutting'], hits: 19, hitMode: 'avgHit' }],
        [shenhe]: [{ path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' }],
      },
    }
    const prices = await teamErPrices(database, teamId, 'F', teamOpt, {
      builds: builds as never,
      weapons: weapons as never,
    })
    // Both have non-ER weapons, so artifact ER (51.8 + 15) is excluded from floor -> floor = 100
    expect(prices[ayaka]?.roll).toBeGreaterThan(0)
    expect(prices[ayaka]?.floor).toBeCloseTo(100, 1)
    expect(prices[shenhe]?.roll).toBeGreaterThan(0)
    // (the most its pieces can add, 15 and 51.8)
    expect(prices[ayaka]?.cap).toBeCloseTo(166.8, 1)
    const changes = (of: typeof prices) => {
      const at = (need: number) => ({
        dps: 0,
        time: 20,
        er: { [ayaka]: need },
        warnings: [],
      })
      const cost = (need: number) => erCostOf(of)(at(need), at(140))
      return { less: cost(140) - cost(120), more: cost(160) - cost(140) }
    }
    // Its artifacts tell what a need costs: 20% less frees as much as 20% more takes
    const { less, more } = changes(prices)
    expect(more).toBeGreaterThan(0)
    expect(less).toBeCloseTo(more)

    // (with weapons optimized they don't: a lower need counts for less, more of it once it frees
    // the ER Sands, below 166.8 − 51.8)
    const weaponsToo = await teamErPrices(
      database,
      teamId,
      'F',
      { ...teamOpt, optimizeWeapons: true },
      { builds: builds as never, weapons: weapons as never }
    )
    expect(weaponsToo[ayaka]?.steps).toBeUndefined()
    expect(weaponsToo[ayaka]?.saveScale).toBeLessThan(1)
    expect(weaponsToo[ayaka]?.sandsFree).toBeCloseTo(115, 1)
    const rolls = changes(weaponsToo)
    expect(rolls.more).toBeGreaterThan(rolls.less * 2)

    // (kept members are not re-optimized: their needs cost nothing, and can't pass what they have)
    const keptPrices = await teamErPrices(
      database,
      teamId,
      'F',
      { ...teamOpt, keep: [shenhe] },
      { builds: builds as never, weapons: weapons as never }
    )
    expect(keptPrices[ayaka]?.roll).toBeGreaterThan(0)
    expect(keptPrices[shenhe]?.roll).toBe(0)
    expect(keptPrices[shenhe]?.cap).toBe(keptPrices[shenhe]?.floor)

    // (it lets the page paint before its first evaluation and between its long steps: a search
    // started by a click shows it running at once)
    let pauses = 0
    const paused = teamErPrices(
      database,
      teamId,
      'F',
      teamOpt,
      { builds: builds as never, weapons: weapons as never },
      async () => {
        pauses++
      }
    )
    expect(pauses).toBe(1)
    const pausedPrices = await paused
    // (team data, its stats, the inventory's reach, then two per member)
    expect(pauses).toBe(7)
    expect(pausedPrices).toEqual(prices)

    // (a flower of another set with more of it: what the team deals less with that, but for what
    // the builds found for a rotation make up elsewhere)
    const other = database.arts.new({
      setKey: 'NoblesseOblige',
      slotKey: 'flower',
      level: 20,
      rarity: 5,
      mainStatKey: 'hp',
      location: '',
      lock: false,
      substats: [
        { key: 'enerRech_', value: 35 },
        { key: 'hp_', value: 5 },
        { key: 'def', value: 20 },
        { key: 'def_', value: 7 },
      ],
    })
    const dealt = (flower: string) =>
      evaluateTeamRotation(database, teamId, 'F', {
        arts: Object.fromEntries(
          Object.entries(builds).map(([key, build]) => [
            key,
            Object.values(key === ayaka ? { ...build, flower } : build).map(
              (id) => database.arts.get(id)!
            ),
          ])
        ),
        weapons: Object.fromEntries(
          Object.entries(weapons).map(([key, id]) => [
            key,
            database.weapons.get(id)!,
          ])
        ),
        attacks: teamOpt.attacks,
      })!.total
    const { steps } = (
      await teamErPrices(database, teamId, 'F', teamOpt, {
        builds: builds as never,
        weapons: weapons as never,
      })
    )[ayaka]!
    expect(steps!.map(({ er }) => Math.round(er))).toEqual([167, 187])
    expect(steps![0].cost).toBe(0)
    const had = dealt(builds[ayaka]['flower'])
    expect(steps![1].cost).toBeCloseTo((0.96 * had - dealt(other)) / 20, 3)
  })
})
