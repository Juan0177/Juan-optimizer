import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { KqmResult } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmTeamSensitivity,
  optimizeTeamKqm,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { beforeAll, describe, expect, it } from 'vitest'
import type { RotationScore } from '../rotationCandidate'
import type { ErPrice } from '../rotationSearchEr'
import {
  energyFits,
  erCostOf,
  erNeedCost,
  kqmErPrices,
} from '../rotationSearchEr'

const score = (
  er: RotationScore['er'],
  more: Partial<RotationScore> = {}
): RotationScore => ({ dps: 100, time: 20, er, warnings: [], ...more })

describe('what an Energy Recharge need costs a build', () => {
  const price: ErPrice = {
    roll: 2,
    er: 5,
    floor: 120,
    rolls: { plain: 10, sands: 8 },
    sands: { er: 51.8, cost: 30 },
  }
  it('nothing up to the floor, then a roll of damage a roll of ER', () => {
    expect(erNeedCost(price, 110)).toBe(0)
    expect(erNeedCost(price, 150)).toBeCloseTo((30 / 5) * 2)
    expect(erNeedCost(price, 165)).toBeCloseTo((45 / 5) * 2)
  })
  it('an ER Sands once the substats cannot hold it, and the rolls above it', () => {
    // (55 over the floor is 11 rolls, one more than the artifacts hold without the Sands)
    expect(erNeedCost(price, 175)).toBeCloseTo(30 + ((55 - 51.8) / 5) * 2)
  })
  it('an ER Sands where it is cheaper than the rolls it replaces', () => {
    const cheap = { ...price, sands: { er: 51.8, cost: 5 } }
    expect(erNeedCost(cheap, 170)).toBeCloseTo(5)
  })
  it('no less than what the artifacts there are lose for it', () => {
    const { sands: _, rolls: __, ...plain } = price
    const own: ErPrice = {
      ...plain,
      steps: [
        { er: 130, cost: 0 },
        { er: 160.2, cost: 3 },
        { er: 190, cost: 40 },
      ],
    }
    expect(erNeedCost(own, 125)).toBeCloseTo((5 / 5) * 2)
    // (its rolls cost more than another build would)
    expect(erNeedCost(own, 160.2)).toBeCloseTo((40.2 / 5) * 2)
    // (its set can have no more than that)
    expect(erNeedCost(own, 160.3)).toBe(40)
    expect(erNeedCost(own, 300)).toBeCloseTo((180 / 5) * 2)
  })
  it('an inventory build credits freeing its ER Sands more than freeing substats', () => {
    const cost = erCostOf({
      Xiangling: { roll: 3, er: 5, floor: 110, saveScale: 0.3, sandsFree: 130 },
    })
    const base = score({ Xiangling: 170 })
    const at = (need: number) =>
      cost(base, base) - cost(score({ Xiangling: need }), base)
    expect(at(140)).toBeCloseTo(0.3 * (30 / 5) * 3)
    expect(at(125)).toBeCloseTo(0.65 * (45 / 5) * 3)
  })
  it('one roll of a damage stat for each roll a lower need frees, part of it from an inventory', () => {
    const cost = (saveScale?: number) =>
      erCostOf({ Neuvillette: { roll: 3, er: 5, floor: 110, saveScale } })
    const base = score({ Neuvillette: 140 })
    const change = (need: number, saveScale?: number) =>
      cost(saveScale)(score({ Neuvillette: need }), base) -
      cost(saveScale)(base, base)
    expect(change(100)).toBeCloseTo((-30 / 5) * 3)
    expect(change(160)).toBeCloseTo((20 / 5) * 3)
    // (what a higher need takes is paid in full)
    expect(change(160, 0.3)).toBeCloseTo((20 / 5) * 3)
    expect(change(120, 0.3)).toBeCloseTo((-20 / 5) * 3 * 0.3)
  })
})

describe('the Energy Recharge a search lets a rotation need', () => {
  const seed = score({ Furina: 150, Xianyun: 100 })
  it('up to what the builds can reach, where known', () => {
    const fits = energyFits(seed, 20, { Furina: 160 }, { Furina: 180 })
    expect(fits(score({ Furina: 180, Xianyun: 120 }))).toBe(true)
    expect(fits(score({ Furina: 181 }))).toBe(false)
    // (Xianyun's reach is not known: the seed's need and the slack)
    expect(fits(score({ Xianyun: 121 }))).toBe(false)
  })
  it('up to what the builds have, or its start’s need and a slack', () => {
    const fits = energyFits(seed, 20, { Furina: 200 })
    expect(fits(score({ Furina: 200, Xianyun: 120 }))).toBe(true)
    expect(fits(score({ Furina: 201, Xianyun: 100 }))).toBe(false)
    expect(fits(score({ Furina: 150, Xianyun: 121 }))).toBe(false)
  })
  it('never less than the rotation it starts from needs', () => {
    const fits = energyFits(seed, 20, {}, { Furina: 140 })
    expect(fits(score({ Furina: 150 }))).toBe(true)
    expect(fits(score({ Furina: 151 }))).toBe(false)
  })
})

describe('a KQM result’s Energy Recharge prices', () => {
  const raiden: CharacterKey = 'RaidenShogun'
  const bennett: CharacterKey = 'Bennett'
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  let teamId = ''
  let teamOpt: TeamOpt
  let result: KqmResult
  beforeAll(async () => {
    for (const key of [raiden, bennett])
      database.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
        constellation: 0,
      })
    teamId = database.teams.new({
      loadoutData: [
        { teamCharId: database.teamChars.new(raiden) },
        { teamCharId: database.teamChars.new(bennett) },
      ] as LoadoutDatum[],
    })
    teamOpt = {
      ...initTeamOpt(),
      kqm: { refinement5: 1, refinement4: 5, talents: 10 },
      attacks: {
        [raiden]: [
          { path: ['burst', 'dmg'], hits: 1, hitMode: 'avgHit' },
          { path: ['burst', 'hit1'], hits: 12, hitMode: 'avgHit' },
        ],
        [bennett]: [{ path: ['skill', 'press'], hits: 2, hitMode: 'avgHit' }],
      },
    }
    result = (await optimizeTeamKqm({
      database,
      teamId,
      gender: 'F',
      teamOpt,
      maxRounds: 2,
    }))!
  }, 300_000)

  it('the floor leaves out an ER Sands: the same with or without one', async () => {
    const build = result.builds[raiden]!
    const worn = await kqmErPrices(database, teamId, 'F', teamOpt, result)
    const sands = worn[raiden]!.sands!
    expect(sands.er).toBeGreaterThan(40)
    const swapped: KqmResult = {
      ...result,
      builds: {
        ...result.builds,
        [raiden]: {
          ...build,
          mains: {
            ...build.mains,
            sands: build.mains.sands === 'enerRech_' ? 'atk_' : 'enerRech_',
          },
        },
      },
      energyRecharge: {
        ...result.energyRecharge,
        [raiden]: {
          ...result.energyRecharge[raiden]!,
          value:
            result.energyRecharge[raiden]!.value +
            (build.mains.sands === 'enerRech_' ? -sands.er : sands.er),
        },
      },
    }
    const other = await kqmErPrices(database, teamId, 'F', teamOpt, swapped)
    expect(other[raiden]!.floor).toBeCloseTo(worn[raiden]!.floor, 6)
    expect(other[raiden]!.cap).toBeCloseTo(worn[raiden]!.cap!, 6)
    expect(worn[raiden]!.cap).toBeGreaterThan(worn[raiden]!.floor)
  })

  it('a roll of ER costs what it takes from damage, less what it adds (Raiden’s Burst)', async () => {
    const prices = await kqmErPrices(database, teamId, 'F', teamOpt, result)
    const sensitivity = kqmTeamSensitivity(
      database,
      teamId,
      'F',
      teamOpt,
      result
    )
    const member = sensitivity.members.find((m) => m.characterKey === raiden)!
    const gains = sensitivity.substats(member)
    const erGain = gains.enerRech_! - sensitivity.base!
    expect(erGain).toBeGreaterThan(0)
    const best = Math.max(
      ...(
        ['hp_', 'atk_', 'def_', 'eleMas', 'critRate_', 'critDMG_'] as const
      ).map((s) => (gains[s] ?? 0) - sensitivity.base!)
    )
    const time = result.played?.exactTime ?? result.played?.rotationTime ?? 20
    expect(prices[raiden]!.roll).toBeCloseTo((best - erGain) / time, 6)
  })
})
