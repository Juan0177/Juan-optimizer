/** Hu Tao, Yelan, Xingqiu and Zhongli with one Staff of Homa and one Favonius Lance, in inventories of many sizes */
import { SandboxStorage } from '@genshin-optimizer/common/database'
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import type {
  ArtifactSlotKey,
  CharacterKey,
  MainStatKey,
  RefinementKey,
  SubstatKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOpt } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase, initTeamOpt } from '@genshin-optimizer/gi/db'
import { expect } from 'vitest'
import type { OptimizeTeamRequest } from '../solve'
import { optimizeTeam } from '../solve'
import { localSolve } from './teamOptCertificate'

const TEAM = ['HuTao', 'Yelan', 'Xingqiu', 'Zhongli'] as const
const START: Record<(typeof TEAM)[number], WeaponKey> = {
  HuTao: 'BeginnersProtector',
  Yelan: 'HuntersBow',
  Xingqiu: 'DullBlade',
  Zhongli: 'BeginnersProtector',
}
const MAINS: Record<ArtifactSlotKey, MainStatKey[]> = {
  flower: ['hp'],
  plume: ['atk'],
  sands: ['hp_', 'atk_', 'enerRech_', 'eleMas'],
  goblet: ['pyro_dmg_', 'hydro_dmg_', 'geo_dmg_'],
  circlet: ['critRate_', 'critDMG_'],
}
const ROLLS: [SubstatKey, number][] = [
  ['critRate_', 3.5],
  ['critDMG_', 7],
  ['enerRech_', 5.8],
  ['hp_', 5.3],
  ['atk_', 5.3],
  ['eleMas', 21],
]

export function energyWeaponTeam(
  seed: number,
  hits: Partial<Record<CharacterKey, number>>,
  pieces = 9
) {
  let state = seed
  const random = (n: number) => {
    state = (state * 1103515245 + 12345) % 2147483648
    return Math.floor((state / 2147483648) * n)
  }
  const database = new ArtCharDatabase(1, new SandboxStorage({}))
  const weapon = (
    key: WeaponKey,
    refinement: RefinementKey,
    wielder?: CharacterKey
  ) =>
    database.weapons.new({
      key,
      level: 90,
      ascension: 6,
      refinement,
      location: wielder ? charKeyToLocCharKey(wielder) : '',
      lock: false,
    })
  for (const key of TEAM) {
    database.chars.set(key, {
      key,
      level: 90,
      ascension: 6,
      talent: { auto: 9, skill: 9, burst: 9 },
      constellation: key === 'Xingqiu' ? 6 : 0,
    })
    weapon(START[key], 1, key)
  }
  const homa = weapon('StaffOfHoma', 1)
  const favonius = weapon('FavoniusLance', 5)
  for (const slotKey of allArtifactSlotKeys)
    for (let i = 0; i < pieces; i++) {
      const mainStatKey = MAINS[slotKey][i % MAINS[slotKey].length]
      const free = ROLLS.filter(([key]) => key !== mainStatKey)
      const substats = Array.from({ length: 4 }, () => {
        const [[key, roll]] = free.splice(random(free.length), 1)
        return { key, value: roll * (1 + random(3)) }
      })
      database.arts.new({
        setKey: (['EmblemOfSeveredFate', 'NoblesseOblige'] as const)[random(2)],
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey,
        location: '',
        lock: false,
        substats,
      })
    }
  const teamId = database.teams.new({
    loadoutData: TEAM.map((key) => ({
      teamCharId: database.teamChars.new(key),
    })) as LoadoutDatum[],
  })
  const calculator = defaultEnergyCalculator(TEAM, 21, 'HuTao')
  calculator.members.HuTao!.favoniusProcs = 3
  calculator.members.HuTao!.burstEvery = 0
  calculator.members.Zhongli!.favoniusProcs = 1
  calculator.members.Zhongli!.favoniusCatchBy = 'HuTao'
  calculator.members.Zhongli!.burstEvery = 0
  const attack = (key: CharacterKey, path: string[], count: number) => ({
    [key]: [{ path, hits: hits[key] ?? count, hitMode: 'avgHit' as const }],
  })
  const teamOpt: TeamOpt = {
    ...initTeamOpt(),
    rotationTime: 21,
    optimizeWeapons: true,
    energySource: 'calculator',
    energyCalculator: calculator,
    attacks: {
      ...attack('HuTao', ['charged', 'dmg'], 9),
      ...attack('Yelan', ['burst', 'throwDmg'], 45),
      ...attack('Xingqiu', ['burst', 'dmg'], 40),
      ...attack('Zhongli', ['skill', 'resonance'], 8),
    },
  }
  const run = async (
    without: Record<string, CharacterKey[]> = {},
    request: Partial<OptimizeTeamRequest> = {}
  ) => {
    const result = await optimizeTeam({
      database,
      teamId,
      gender: 'F',
      teamOpt: { ...teamOpt, excludedWeaponMembers: without },
      solve: localSolve,
      skipRankings: true,
      ...request,
    })
    expect(Object.values(result!.after.unmet).flat()).toEqual([])
    return result!
  }
  return { database, teamId, teamOpt, homa, favonius, run }
}

/** The ways to leave a weapon to one of the two, or to neither */
const waysFor = (homa: string, favonius: string) =>
  [
    { [homa]: ['Zhongli'] },
    { [homa]: ['HuTao'] },
    { [homa]: ['Zhongli'], [favonius]: ['HuTao'] },
  ] as Record<string, CharacterKey[]>[]

/** Hu Tao's hits count most: whether Homa goes to Hu Tao and Favonius to Zhongli, and no other way does more */
export async function expectDamageOnHuTao(seed: number) {
  const { homa, favonius, run } = energyWeaponTeam(seed, { HuTao: 25 }, 40)
  const found = await run()
  expect([found.weapons.HuTao, found.weapons.Zhongli]).toEqual([homa, favonius])
  for (const without of waysFor(homa, favonius))
    expect(found.after.total).toBeGreaterThanOrEqual(
      (await run(without)).after.total * (1 - 1e-9)
    )
}

/** Whether a run ends no lower than one that leaves a weapon to one of the two */
export async function expectNoLower(
  seed: number,
  hits: Partial<Record<CharacterKey, number>>
) {
  const { homa, favonius, run } = energyWeaponTeam(seed, hits)
  const { total } = (await run()).after
  for (const without of waysFor(homa, favonius)) {
    // (without Hu Tao's Favonius some of them have no team that meets its requirements)
    const other = await run(without).catch(() => undefined)
    expect(
      total / (other?.after.total ?? total),
      JSON.stringify([seed, hits, without])
    ).toBeGreaterThan(1 - 1e-9)
  }
}
