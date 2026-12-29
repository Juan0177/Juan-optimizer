import { SandboxStorage } from '@genshin-optimizer/common/database'
import type * as Energy from '@genshin-optimizer/engine/energy'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type { KqmPlayed } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { optimizeTeamKqm } from '../kqm'
import { createKqmRunProblems } from '../kqmRunProblems'
import { createKqmRunSettings } from '../kqmRunSettings'
import { kqmWeapons } from '../kqmWeapons'
import { setup } from './kqmTestTeam'

const ayaka: CharacterKey = 'KamisatoAyaka'
const shenhe: CharacterKey = 'Shenhe'

/**
 * KQM loaded anew with an ER calculator that has no target for Shenhe (a member a timed trace has
 * no requirement for); other files in the worker may have loaded it with the real one
 */
async function kqmWithoutShenheTarget() {
  vi.resetModules()
  vi.doMock('@genshin-optimizer/engine/energy', async (orig) => {
    const energy = (await orig()) as typeof Energy
    return {
      ...energy,
      solverEnergyTargets: (
        ...args: Parameters<typeof Energy.solverEnergyTargets>
      ) => {
        const { [shenhe]: _, ...rest } = energy.solverEnergyTargets(...args)
        return rest
      },
    }
  })
  const mocked = await import('../kqm.js')
  vi.doUnmock('@genshin-optimizer/engine/energy')
  return mocked.optimizeTeamKqm
}

describe('KQM with the ER calculator', () => {
  afterAll(() => vi.resetModules())

  it('shares timed filters only for a matching team, calculator and play', () => {
    const { database, teamId, teamOpt } = setup()
    teamOpt.kqm = {
      ...teamOpt.kqm!,
      energySource: 'calculator',
      energyCalculator: {
        ...defaultEnergyCalculator([ayaka, shenhe], 20),
        method: 'timed',
      },
    }
    const args = {
      database,
      teamId,
      teamOpt,
      isCancelled: () => false,
      attackStates: undefined,
      comparison: undefined,
      from: undefined,
      initialPlayed: undefined,
      only: undefined,
      replay: undefined,
    }
    const settings = createKqmRunSettings(args)
    const { builds, filtersFor, conditionals } = createKqmRunProblems(
      settings,
      {
        ...args,
        gender: 'F',
        inline: true,
        builders: undefined,
        skipRankings: undefined,
        spaceLimits: undefined,
        atLeast: undefined,
      }
    )
    const hit = filtersFor(builds)
    expect(filtersFor(structuredClone(builds))).toBe(hit)
    const other = structuredClone(builds)
    other[ayaka]!.rolls.critRate_ = (other[ayaka]!.rolls.critRate_ ?? 0) + 1
    expect(filtersFor(other)).not.toBe(hit)
    expect(filtersFor(builds, { ...settings.calculator.value! })).not.toBe(hit)
    expect(filtersFor(builds)).toBe(hit)
    settings.calculator.value = { ...settings.calculator.value! }
    const next = filtersFor(builds)
    expect(next).not.toBe(hit)
    conditionals.value = { ...conditionals.value }
    expect(filtersFor(builds)).not.toBe(next)
  })

  it('takes a play’s own Energy for a team with a Sacrificial weapon, whether or not a Skill resets', () => {
    const { database, teamId, teamOpt } = setup()
    teamOpt.kqm = {
      ...teamOpt.kqm!,
      energySource: 'calculator',
      energyCalculator: defaultEnergyCalculator([ayaka, shenhe], 20),
    }
    const play: KqmPlayed = {
      attacks: teamOpt.attacks,
      rotationTime: 20,
      energy: { members: { [shenhe]: { burstEvery: 3 } } },
    }
    const { calculator, calculatorOn } = createKqmRunSettings({
      database,
      teamId,
      teamOpt,
      isCancelled: () => false,
      attackStates: undefined,
      comparison: undefined,
      from: undefined,
      initialPlayed: play,
      only: undefined,
      replay: undefined,
    })
    const holding = (key: WeaponKey) =>
      ({ [ayaka]: { weapon: { key, refinement: 5 } } }) as Parameters<
        typeof calculatorOn
      >[0]
    const every = (settings: typeof calculator.value) =>
      settings?.members[shenhe]?.burstEvery
    expect(every(calculator.value)).toBe(1)

    const other = 'AmenomaKageuchi'
    expect(calculatorOn(holding(other))).toBe(calculator.value)
    expect(every(calculatorOn(holding('SacrificialSword')))).toBe(3)

    const itsOwn = { ...play, energyRotationTime: 18 }
    expect(every(calculatorOn(holding(other), itsOwn))).toBe(1)
    const reset = calculatorOn(holding('SacrificialSword'), itsOwn)
    expect(every(reset)).toBe(3)
    expect(reset?.rotationTime).toBe(18)
  })

  it('ranks a set that takes its wearer’s Energy by the Energy Recharge it asks for', async () => {
    const { database, teamId, teamOpt } = setup()
    const settings = defaultEnergyCalculator([ayaka, shenhe], 20)
    // (170% for Ayaka by themselves; Shimenawa's drain, played 3 times, would ask for 300%)
    Object.assign(settings.members[ayaka]!, {
      flatEnergy: 40,
      shimenawaProcs: 3,
    })
    settings.members[shenhe]!.flatEnergy = 40
    teamOpt.kqm = {
      ...teamOpt.kqm!,
      energySource: 'calculator',
      energyCalculator: settings,
      weaponList: 2,
      excludedWeapons: [ayaka, shenhe].flatMap((k) =>
        kqmWeapons(k, undefined, { all: true })
          .map((w) => w.key)
          .filter((w) => w !== 'AmenomaKageuchi' && w !== 'CalamityQueller')
      ),
    }
    teamOpt.attacks = {
      [ayaka]: [{ path: ['normal', '0'], hits: 20, hitMode: 'avgHit' }],
    }
    const result = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      maxRounds: 1,
    }))!
    const { sets } = result.rankings[ayaka]!
    const short = sets.filter((s) => s.unmet).map((s) => s.sets)
    expect(sets.length).toBeGreaterThan(10)
    expect(short).toEqual([{ ShimenawasReminiscence: 4 }])
  }, 60_000)

  it('gives a member the calculator has no target for no requirement', async () => {
    const optimizeTeamKqm = await kqmWithoutShenheTarget()
    const database = new ArtCharDatabase(1, new SandboxStorage({}))
    for (const [key, weapon] of [
      [ayaka, 'MistsplitterReforged'],
      [shenhe, 'CalamityQueller'],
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
        location: charKeyToLocCharKey(key),
        lock: false,
      })
    }
    const teamId = database.teams.new({
      loadoutData: [ayaka, shenhe].map((k) => ({
        teamCharId: database.teamChars.new(k),
      })) as LoadoutDatum[],
    })
    const settings = defaultEnergyCalculator([ayaka, shenhe], 20)
    const teamOpt: TeamOpt = {
      ...initTeamOpt(),
      kqm: {
        refinement5: 1,
        refinement4: 5,
        talents: 10,
        energySource: 'calculator',
        energyCalculator: settings,
        excludedWeapons: [
          ...kqmWeapons(ayaka, undefined, { all: true })
            .map((w) => w.key)
            .filter((key) => key !== 'PrototypeRancour'),
          ...kqmWeapons(shenhe, undefined, { all: true })
            .map((w) => w.key)
            .filter((key) => key !== 'FavoniusLance'),
        ],
        weaponList: 2,
      },
      attacks: {
        [ayaka]: [{ path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' }],
        [shenhe]: [{ path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' }],
      },
    }
    const result = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      maxRounds: 1,
    }))!
    expect(Number.isFinite(result.after.total)).toBe(true)
    expect(result.after.unmet[shenhe] ?? []).toEqual([])
    expect(result.energyRecharge[shenhe]?.target ?? 100).toBe(100)
  }, 300_000)
})
