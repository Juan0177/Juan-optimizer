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
import type { RotationScore } from '../rotationSearch'
import { energyFits, samePlay, searchRotations } from '../rotationSearch'
import type { ErPrice } from '../rotationSearchEr'
import { erCostOf, erNeedCost, kqmErPrices } from '../rotationSearchEr'

const names = (keys: CharacterKey[]) =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))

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
  it('never less than the rotation it starts from needs', () => {
    const fits = energyFits(seed, 20, {}, { Furina: 140 })
    expect(fits(score({ Furina: 150 }))).toBe(true)
    expect(fits(score({ Furina: 151 }))).toBe(false)
  })
})

describe('rotations that play the same', () => {
  it('have the same DPS, time and Energy Recharge needs', () => {
    expect(samePlay(score({ Xiangling: 150 }), score({ Xiangling: 150 }))).toBe(
      true
    )
    // (a support moved before the member who catches its particles: the same damage, less ER)
    expect(samePlay(score({ Xiangling: 150 }), score({ Xiangling: 130 }))).toBe(
      false
    )
  })
})

describe('the jitter warnings of the rotation a search measures from', () => {
  const members = names(['Furina', 'Neuvillette'])
  const seed = 'Furina E Q -> Neuvillette Q E N1 CA'
  const dps = (text: string) => (/Neuvillette[^->]*N2/.test(text) ? 105 : 100)
  const search = (jitterWarnings?: string[]) =>
    searchRotations({
      seed,
      members,
      score: async (texts) =>
        texts.map((text) => ({
          dps: dps(text),
          time: 20,
          er: {},
          warnings: [],
        })),
      // (every rotation, the reference too, waits at one of the offsets)
      verify: async (texts) =>
        texts.map((text) => [
          { dps: dps(text), time: 20, er: {}, warnings: ['waits'] },
        ]),
      reference: {
        text: seed,
        dps: 100,
        time: 20,
        er: {},
        warnings: [],
        robustEstimate: 100,
        jitterWarnings,
      },
      deadline: Date.now() + 60_000,
      maxRounds: 2,
    })
  it('do not make a rotation whose offsets warn of them too fragile', async () => {
    const result = await search(['waits'])
    expect(result.best[0].text).toMatch(/Neuvillette[^->]*N2/)
  })
  it('(unknown to it, the same rotation is taken for fragile)', async () => {
    const result = await search()
    expect(result.best[0].text).not.toMatch(/Neuvillette[^->]*N2/)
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
