import { SandboxStorage } from '@genshin-optimizer/common/database'
import {
  calculateEnergyRecharge,
  defaultEnergyCalculator,
} from '@genshin-optimizer/engine/energy'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
  MainStatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import type { OptimizeTeamRequest } from '../solve'
import { optimizeTeam } from '../solve'
import { TeamOptRequirementsUnmet } from '../solveTypes'
import { localSolve } from './teamOptCertificate'

const roster = [
  ['Fischl', 'Slingshot'],
  ['Xiangling', 'BlackTassel'],
] as const
const mains = {
  flower: 'hp',
  plume: 'atk',
  sands: 'def_',
  goblet: 'def_',
  circlet: 'def_',
} satisfies Record<ArtifactSlotKey, MainStatKey>
const er = ['basic', 'enerRech_']

/**
 * Two members with full builds of 100 % Energy Recharge, and two sets whose two pieces give 20 %
 * more, in the same two slots: no build has both. `needs`: their minimums (%)
 */
function team(needs: Partial<Record<CharacterKey, number>>) {
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const piece = (
    setKey: ArtifactSetKey,
    slotKey: ArtifactSlotKey,
    location: CharacterKey | '',
    energy = 0
  ) =>
    database.arts.new({
      setKey,
      slotKey,
      level: 20,
      rarity: 5,
      mainStatKey: mains[slotKey],
      location: location && charKeyToLocCharKey(location),
      lock: false,
      substats: [
        { key: 'def', value: 23 },
        { key: 'eleMas', value: 23 },
        { key: 'critRate_', value: 3.9 },
        energy
          ? { key: 'enerRech_', value: energy }
          : { key: 'critDMG_', value: 7.8 },
      ],
    })
  const weapon = (key: WeaponKey, location: CharacterKey | '') =>
    database.weapons.new({
      key,
      level: 90,
      ascension: 6,
      refinement: 1,
      location: location && charKeyToLocCharKey(location),
      lock: false,
    })
  const loadoutData = roster.map(([key, own]) => {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 1, skill: 1, burst: 1 },
      constellation: 0,
    })
    weapon(own, key)
    for (const slotKey of Object.keys(mains) as ArtifactSlotKey[])
      piece('GladiatorsFinale', slotKey, key)
    const teamCharId = database.teamChars.new(key, {})
    const value = needs[key]
    if (value)
      database.optConfigs.set(database.teamChars.get(teamCharId)!.optConfigId, {
        statFilters: { [JSON.stringify(er)]: [{ value, disabled: false }] },
      })
    return { teamCharId }
  })
  for (const set of ['EmblemOfSeveredFate', 'SilkenMoonsSerenade'] as const)
    for (const slot of ['flower', 'plume'] as const) piece(set, slot, '')
  const teamId = database.teams.new({
    loadoutData: loadoutData as LoadoutDatum[],
  })
  const run = (
    more: Partial<TeamOpt> = {},
    request: Partial<OptimizeTeamRequest> = {}
  ) =>
    optimizeTeam({
      database,
      teamId,
      gender: 'F',
      teamOpt: {
        ...initTeamOpt(),
        attacks: {
          Fischl: [{ path: ['burst', 'dmg'], hits: 1, hitMode: 'avgHit' }],
        },
        ...more,
      },
      solve: localSolve,
      ...request,
    })
  /** What a run says of the minimums it can't meet */
  const unmet = async (more: Partial<TeamOpt> = {}) => {
    const error = await run(more).then(
      () => undefined,
      (e) => e
    )
    if (!(error instanceof TeamOptRequirementsUnmet))
      expect.fail(`the run ended with ${error?.message ?? 'a result'}`)
    return error.shortfalls
  }
  /** The sets each member's build has two pieces of or more */
  const setsOf = (builds: Awaited<ReturnType<typeof run>> & object) =>
    Object.values(builds.builds).map((build) =>
      Object.values(build ?? {}).map((id) => database.arts.get(id)?.setKey)
    )
  return { piece, weapon, run, unmet, setsOf }
}

/** An ER calculator of which the team needs this much (%): by how often each one's Burst is used */
function automatic(
  needs: Partial<Record<CharacterKey, number>>
): Partial<TeamOpt> {
  const keys = roster.map(([key]) => key)
  const energyCalculator = defaultEnergyCalculator(keys, 20, 'Fischl')
  const { members } = calculateEnergyRecharge(keys, energyCalculator)
  for (const key of keys)
    energyCalculator.members[key]!.burstEvery = needs[key]
      ? members[key]!.required / needs[key]
      : 0
  const { targets } = calculateEnergyRecharge(keys, energyCalculator)
  expect(targets).toMatchObject(needs)
  return { energySource: 'calculator', energyCalculator }
}

describe('a minimum no build reaches', () => {
  it('is told with the most one does, not with what its member wore', async () => {
    const { unmet } = team({ Fischl: 130 })
    const { Fischl, ...others } = await unmet({ keep: ['Xiangling'] })
    expect(others).toEqual({})
    expect(Fischl).toEqual([
      { path: er, min: expect.closeTo(1.3, 8), value: expect.closeTo(1.2, 9) },
    ])
  })

  it('…with the weapon that comes closest', async () => {
    const { weapon, unmet } = team({ Fischl: 175 })
    weapon('EndOfTheLine', '')
    const { Fischl } = await unmet({
      keep: ['Xiangling'],
      optimizeWeapons: true,
    })
    expect(Fischl).toEqual([
      {
        path: er,
        min: expect.closeTo(1.75, 8),
        value: expect.closeTo(1.2 + 0.459, 3),
      },
    ])
  })

  it('…and beside what a teammate needs too, where the pieces are enough for one', async () => {
    const { piece, unmet } = team({ Fischl: 125, Xiangling: 125 })
    for (const slot of ['flower', 'plume', 'circlet'] as const)
      piece('GladiatorsFinale', slot, '', 6.5)
    const shortfalls = await unmet()
    const [[, [missed]]] = Object.entries(shortfalls)
    expect(Object.keys(shortfalls)).toHaveLength(1)
    // (one has a pair and the circlet, 126.5 %: the other pair is left, or two pieces of 6.5 %)
    expect(missed).toEqual({
      path: er,
      min: expect.closeTo(1.25, 8),
      value: expect.closeTo(1.2, 9),
    })
  })
})

describe('Automatic ER just out of reach', () => {
  const keep: CharacterKey[] = ['Xiangling']

  it.each([
    120.1, 120.5, 120.9,
  ])('gives builds: %s %% where the most is 120 %%', async (need) => {
    const { run, setsOf } = team({})
    const result = await run({ keep, ...automatic({ Fischl: need }) })
    expect(result!.after.unmet).toEqual({})
    const pair = setsOf(result!)[0].filter((set) => set !== 'GladiatorsFinale')
    expect(pair).toHaveLength(2)
    expect(new Set(pair).size).toBe(1)
  })

  it('gives everyone theirs where several are', async () => {
    const { run } = team({})
    const needs = automatic({ Fischl: 120.1, Xiangling: 120.1 })
    const result = await run(needs)
    expect(result!.after.unmet).toEqual({})
  })

  it('is still out of reach from 1 % on, told with all it needs', async () => {
    const { unmet } = team({})
    const needs = { keep, ...automatic({ Fischl: 121.5 }) }
    expect(await unmet(needs)).toEqual({
      Fischl: [
        {
          path: er,
          min: expect.closeTo(1.215, 8),
          value: expect.closeTo(1.2, 9),
        },
      ],
    })
  })

  it('…and where only one of two is near', async () => {
    const { unmet } = team({})
    const needs = automatic({ Fischl: 120.1, Xiangling: 150 })
    const { Fischl, Xiangling } = await unmet(needs)
    expect(Xiangling?.[0].min).toBeCloseTo(1.5, 8)
    expect(Fischl?.[0].min ?? 1.201).toBeCloseTo(1.201, 8)
  })

  it('leaves a minimum the player set as it is', async () => {
    const { unmet } = team({ Fischl: 120.1 })
    const { Fischl } = await unmet({ keep })
    expect(Fischl?.[0].min).toBeCloseTo(1.201, 8)
  })

  it('takes no build short of what one reaches', async () => {
    const { piece, run, setsOf } = team({})
    piece('GladiatorsFinale', 'circlet', '', 19.5)
    const result = await run({ keep, ...automatic({ Fischl: 120 }) })
    expect(
      setsOf(result!)[0].filter((s) => s !== 'GladiatorsFinale')
    ).toHaveLength(2)
  })

  it('lets a result with such a build be tried other equipment on', async () => {
    const { run } = team({})
    const needs = { keep, ...automatic({ Fischl: 120.1 }) }
    const result = await run(needs)
    const again = await run(needs, { maxRounds: 0, from: result! })
    expect(again!.after.unmet).toEqual({})
  })
})
