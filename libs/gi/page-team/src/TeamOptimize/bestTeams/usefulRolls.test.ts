/** juanlab: the main's useful rolls, from the substats that raise its damage in the team's rotation */
import type { ArtifactSlotKey, SubstatKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSlotKeys,
  allSubstatKeys,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { KQM_SUBSTAT_ROLLS } from '@genshin-optimizer/gi/solver'
import { describe, expect, it } from 'vitest'
import { replayTeam, withMemoryLocalStorage } from '../tests/replayTeam'
import { mainUsefulRolls, usefulSubstats } from './usefulRolls'

withMemoryLocalStorage()

type Rolls = Partial<Record<SubstatKey, number>>

/** Five pieces holding, together, `rolls` average 5★ rolls of each substat (all on the flower) */
function piecesOf(rolls: Rolls) {
  const substats = (Object.entries(rolls) as [SubstatKey, number][]).map(
    ([key, n]) => ({
      key,
      accurateValue: n * KQM_SUBSTAT_ROLLS[key] * (key.endsWith('_') ? 100 : 1),
    })
  )
  return Object.fromEntries(
    allArtifactSlotKeys.map((slot, i) => [
      slot,
      { rarity: 5, mainStatKey: 'hp', substats: i ? [] : substats },
    ])
  ) as unknown as Record<ArtifactSlotKey, ICachedArtifact>
}

const useful: SubstatKey[] = ['critRate_', 'critDMG_', 'hp_', 'eleMas']
const base: Rolls = {
  critRate_: 7,
  critDMG_: 7,
  hp_: 7,
  eleMas: 7,
  def: 6,
}

describe('mainUsefulRolls', () => {
  it('sums the useful substats in average 5★ rolls', () => {
    expect(mainUsefulRolls(piecesOf(base), useful)).toEqual({
      rolls: 28,
      raw: expect.closeTo(28, 6),
      clamped: false,
      useful,
    })
  })

  it('counts Energy Recharge only up to the requirement', () => {
    // 4 ER rolls on the pieces; base 100: value 122.04
    const withEr = piecesOf({ ...base, enerRech_: 4 })
    expect(
      mainUsefulRolls(withEr, useful, { value: 122.04, required: 111.02 }).raw
    ).toBeCloseTo(28 + 2, 1)
    expect(
      mainUsefulRolls(withEr, useful, { value: 122.04, required: 100 }).raw
    ).toBeCloseTo(28, 1)
    expect(
      mainUsefulRolls(withEr, useful, { value: 122.04, required: 200 }).raw
    ).toBeCloseTo(28 + 4, 1)
    expect(mainUsefulRolls(withEr, useful).raw).toBeCloseTo(28 + 4, 1)
    // never counted twice, even when listed as useful
    expect(mainUsefulRolls(withEr, [...useful, 'enerRech_']).raw).toBeCloseTo(
      28 + 4,
      1
    )
  })

  it('clamps to KQM’s range and says so', () => {
    expect(mainUsefulRolls(piecesOf({ critRate_: 3 }), useful)).toMatchObject({
      rolls: 10,
      clamped: true,
    })
    const maxed = piecesOf(
      Object.fromEntries(allSubstatKeys.map((key) => [key, 6]))
    )
    expect(mainUsefulRolls(maxed, [...allSubstatKeys])).toMatchObject({
      rolls: 45,
      clamped: true,
    })
  })
})

describe('usefulSubstats', () => {
  it('finds what raises the main’s damage without an optimization target', () => {
    const { database, teamId, apply } = replayTeam(
      ['HuTao', 'Xingqiu'],
      'Xingqiu E Q N1 -> HuTao E N1C N1C N1C Q'
    )
    // (a member without a weapon deals no damage)
    for (const [key, location] of [
      ['WhiteTassel', 'HuTao'],
      ['DullBlade', 'Xingqiu'],
    ] as const)
      database.weapons.new({
        key,
        level: 90,
        ascension: 6,
        refinement: 1,
        location,
        lock: false,
      })
    apply()
    const teamOpt = database.teams.get(teamId)!.teamOpt!
    expect(teamOpt.optimizationTarget).toBeUndefined()
    expect(
      usefulSubstats(database, teamId, 'F', teamOpt, 'HuTao').sort()
    ).toEqual(
      ['atk', 'atk_', 'critDMG_', 'critRate_', 'eleMas', 'hp', 'hp_'].sort()
    )
  })
})
