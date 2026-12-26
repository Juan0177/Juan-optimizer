import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  kqmArtData,
  kqmTeamOverrides,
  kqmTeamSensitivity,
  optimizeTeamKqm,
} from '@genshin-optimizer/engine/optimizers/kqm'
import {
  evaluateTeamNodes,
  evaluateTeamRotation,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  teamOptMembers,
  teamRotationNodes,
} from '@genshin-optimizer/engine/team'
import type {
  ArtifactSetKey,
  CharacterKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { kqmErPrices } from '../rotationSearchEr'

const ayaka: CharacterKey = 'KamisatoAyaka'
const shenhe: CharacterKey = 'Shenhe'

function setup() {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  for (const key of [ayaka, shenhe])
    database.chars.set(key, {
      key,
      level: 80,
      ascension: 5,
      talent: { auto: 6, skill: 6, burst: 6 },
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
    kqm: {
      refinement5: 1,
      refinement4: 5,
      talents: 10,
      energyRecharge: { [ayaka]: 100, [shenhe]: 100 },
      // the KQM tab's own switches and enemy, apart from the team's
      teamConditional: { resonance: { ShatteringIce: 'on' }, reaction: {} },
      enemy: { enemyOverride: { enemyLevel: 100, cryo_enemyRes_: 40 } },
    },
    attacks: {
      [ayaka]: [
        { path: ['burst', 'cutting'], hits: 19, hitMode: 'avgHit' },
        { path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' },
      ],
      [shenhe]: [{ path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' }],
    },
  }
  return { database, teamId, teamOpt }
}

describe('what raises team damage, for KQM builds (kqmTeamSensitivity)', () => {
  it('reads the KQM builds as KQM does, and adds one KQM roll, a talent level or a level to them', async () => {
    const { database, teamId, teamOpt } = setup()
    const result = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      maxRounds: 2,
    }))!
    const sensitivity = kqmTeamSensitivity(
      database,
      teamId,
      'F',
      teamOpt,
      result
    )
    // the KQM tab's enemy and switches count (a reading without them would not match)
    expect(sensitivity.base).toBeCloseTo(result.after.total, 6)
    const overrides = kqmTeamOverrides(database, teamId, teamOpt, result)
    const withoutThem = evaluateTeamRotation(database, teamId, 'F', {
      ...overrides,
      arts: overrides.arts!,
      attacks: result.played?.attacks ?? teamOpt.attacks,
    })!.total
    expect(withoutThem).not.toBeCloseTo(result.after.total, 0)

    const [first] = teamOptMembers(database, teamId)
    const rolls = sensitivity.substats(first)
    // one more roll is that roll and nothing else: DEF counts for nobody here
    expect(rolls.def).toBeCloseTo(sensitivity.base!, 6)
    expect(rolls.critDMG_).toBeGreaterThan(sensitivity.base!)
    // KQM's talents (10 here) and level (90), never the members' own (6, level 80)
    expect(sensitivity.character(first, { talent: 'burst' })).toBeUndefined()
    // at KQM's highest, its last level: the team one Burst level lower (9)
    const burst9 = sensitivity.character(first, { talentBelow: 'burst' })!
    expect(burst9).toBeGreaterThan(0)
    expect(burst9).toBeLessThan(sensitivity.base!)
    expect(sensitivity.talentLevel(first, 'burst')).toBe(10)
    expect(sensitivity.character(first, { level: 80 })).toBeUndefined()
    expect(sensitivity.character(first, { level: 95 })).toBeGreaterThan(
      sensitivity.base!
    )
  }, 300_000)

  it('reads a member’s, or everyone’s, artifacts at another standard: the same weapon and sets, its rolls placed again', async () => {
    const { database, teamId, teamOpt } = setup()
    const run = async (kqm: Partial<NonNullable<TeamOpt['kqm']>> = {}) => {
      const settings = { ...teamOpt, kqm: { ...teamOpt.kqm!, ...kqm } }
      const result = (await optimizeTeamKqm({
        database,
        teamId,
        gender: 'F',
        teamOpt: settings,
        maxRounds: 2,
      }))!
      return {
        result,
        sensitivity: kqmTeamSensitivity(
          database,
          teamId,
          'F',
          settings,
          result
        ),
      }
    }
    const { result, sensitivity } = await run()
    const base = sensitivity.base!
    // its own standard again: the run's build
    expect((await sensitivity.standard([ayaka], 'kqms'))! / base).toBeCloseTo(
      1,
      3
    )
    const good = (await sensitivity.standard([ayaka], 'good'))!
    const top = (await sensitivity.standard([ayaka], 'top'))!
    expect(good).toBeGreaterThan(base * 1.02)
    expect(top).toBeGreaterThan(good * 1.05)
    expect(await sensitivity.standard([ayaka], 'casual')).toBeLessThan(base)
    const both = (await sensitivity.standard([ayaka, shenhe], 'good'))!
    expect(both).toBeGreaterThan(good)

    // as a run at that standard finds them with these weapons and sets locked
    for (const [keys, total] of [
      [[ayaka], good],
      [[ayaka, shenhe], both],
    ] as const) {
      const again = await run({
        memberStandards: Object.fromEntries(keys.map((k) => [k, 'good'])),
        lockedWeapons: Object.fromEntries(
          Object.entries(result.builds).map(([k, b]) => [k, [b!.weapon]])
        ),
        lockedSets: Object.fromEntries(
          Object.entries(result.builds).map(([k, b]) => [
            k,
            Object.keys(b!.sets) as ArtifactSetKey[],
          ])
        ),
      })
      for (const key of [ayaka, shenhe])
        expect(again.result.builds[key]!.sets).toEqual(result.builds[key]!.sets)
      expect(total / again.sensitivity.base!).toBeCloseTo(1, 3)
    }
  }, 300_000)

  it('values each roll as the team computed again with it (one problem a member, read at each build)', async () => {
    const { database, teamId, teamOpt } = setup()
    const result = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      maxRounds: 2,
    }))!
    const sensitivity = kqmTeamSensitivity(
      database,
      teamId,
      'F',
      teamOpt,
      result
    )
    const overrides = kqmTeamOverrides(database, teamId, teamOpt, result)
    const attacks = result.played?.attacks ?? teamOpt.attacks
    for (const member of sensitivity.members) {
      const ck = member.characterKey
      const build = result.builds[ck]!
      for (const [key, total] of Object.entries(sensitivity.substats(member))) {
        const rolled = kqmArtData({
          ...build,
          rolls: {
            ...build.rolls,
            [key]: (build.rolls[key as SubstatKey] ?? 0) + 1,
          },
        })
        // (as the whole team was computed before: its formulas built again with the roll)
        const nodes = teamRotationNodes(database, teamId, 'F', {
          ...overrides,
          arts: { ...overrides.arts, [ck]: rolled },
          attacks,
          onField: teamOpt.onField,
        })!
        const again = evaluateTeamNodes(database, teamId, attacks, nodes).total
        expect(Math.abs(total! / again - 1)).toBeLessThan(1e-9)
      }
    }
  }, 300_000)

  it('prices each member’s Energy Recharge in its best damage roll, as the table has it', async () => {
    const { database, teamId, teamOpt } = setup()
    const result = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      maxRounds: 2,
    }))!
    const prices = await kqmErPrices(database, teamId, 'F', teamOpt, result)
    const sensitivity = kqmTeamSensitivity(
      database,
      teamId,
      'F',
      teamOpt,
      result
    )
    const time =
      result.played?.exactTime ??
      result.played?.rotationTime ??
      teamOpt.rotationTime ??
      20
    for (const key of [ayaka, shenhe]) {
      const member = sensitivity.members.find((m) => m.characterKey === key)!
      const { enerRech_, ...others } = sensitivity.substats(member)
      expect(prices[key]!.roll).toBeGreaterThan(0)
      expect(prices[key]!.roll).toBeCloseTo(
        (Math.max(...Object.values(others)) - enerRech_!) / time,
        6
      )
      expect(prices[key]!.er).toBeCloseTo(5.51, 2)
      expect(prices[key]!.floor).toBeCloseTo(
        result.energyRecharge[key]!.value -
          (result.builds[key]!.rolls.enerRech_ ?? 0) * 5.51,
        3
      )
    }
  }, 300_000)
})
