import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { StatFilters } from '@genshin-optimizer/gi/db'
import {
  kqmFormulaIR,
  kqmRollValue,
  scoreOf,
} from '@genshin-optimizer/gi/solver'
import { describe, expect, it } from 'vitest'
import { kqmSetsId, kqmValues } from '../kqmArtifacts'
import type { Roughly } from '../kqmOwnPlays'
import { createKqmRunSettling } from '../kqmRunSettling'
import { compile } from '../kqmSpace'
import type { KqmBuild } from '../kqmTypes'

type Parts = Parameters<typeof createKqmRunSettling>
type Team = Partial<Record<CharacterKey, KqmBuild>>

const holder = 'KaedeharaKazuha'
const mate = 'RaidenShogun'
const members = [holder, mate] as const
const ROLLS = 20
const er = kqmRollValue('enerRech_')

type Circlet = KqmBuild['mains']['circlet']
const buildOf = (
  ck: CharacterKey,
  rolls: KqmBuild['rolls'],
  circlet: Circlet = 'atk_'
): KqmBuild => ({
  weapon: {
    key: ck === holder ? 'FavoniusSword' : 'EngulfingLightning',
    refinement: 1,
  },
  sets: { NoblesseOblige: 4 },
  mains: { sands: 'atk_', goblet: 'atk_', circlet },
  rolls,
})
const sameSets = (a: KqmBuild, b: KqmBuild) =>
  kqmSetsId(a.sets) === kqmSetsId(b.sets)
const amount = (build: KqmBuild, key: string) => kqmValues(build)[key] ?? 0
const bare = amount(buildOf(mate, {}), 'enerRech_')
/** A build's CRIT Rate in rolls, a circlet's too */
const critOf = (build: KqmBuild) =>
  Math.round(
    (1e6 *
      (amount(build, 'critRate_') - amount(buildOf(holder, {}), 'critRate_'))) /
      kqmRollValue('critRate_')
  ) / 1e6

const num = (value: number) => ({
  operation: 'const' as const,
  type: 'number' as const,
  value,
  operands: [] as const,
})
const read = (key: string) => ({
  operation: 'read' as const,
  type: 'number' as const,
  path: ['art', key],
  operands: [] as const,
})

/**
 * Two members whose ATK rolls count `worth` each. The teammate needs `mateNeeds` rolls of Energy
 * Recharge, `perCrit` less for each CRIT roll of the Favonius holder, who needs `holderNeeds`.
 */
function teamOf(
  worn: Record<(typeof members)[number], KqmBuild['rolls']>,
  {
    worth = [1, 3],
    mateNeeds = 4,
    holderNeeds = 0,
    perCrit = 0.5,
    kept = [],
    circlet,
    slowed = 0,
  }: {
    worth?: [number, number]
    mateNeeds?: number
    holderNeeds?: number
    perCrit?: number
    kept?: CharacterKey[]
    circlet?: Circlet
    /** …more where the holder wears other sets than now */
    slowed?: number
  }
) {
  const builds: Team = Object.fromEntries(
    members.map((ck) => [
      ck,
      buildOf(ck, worn[ck], ck === holder ? circlet : undefined),
    ])
  )
  const searched: CharacterKey[] = []
  const needOf = (ck: CharacterKey, state: Team) =>
    bare +
    er *
      (ck === holder
        ? holderNeeds
        : Math.max(0, mateNeeds - perCrit * critOf(state[holder]!)) +
          (sameSets(state[holder]!, builds[holder]!) ? 0 : slowed))
  const problemOf = (ck: CharacterKey, state: Team) => {
    const given = (j: CharacterKey, key: string) =>
      j === ck ? read(key) : num(amount(state[j]!, key))
    return compile(
      {
        graph: kqmFormulaIR([
          {
            operation: 'add',
            operands: members.map((j, i) => ({
              operation: 'mul',
              operands: [num(worth[i]), given(j, 'atk_')],
            })),
          } as never,
          ...members.map((j) => given(j, 'enerRech_')),
        ]),
        nTerms: 1,
        mins: members.map((j) => needOf(j, state)),
        scales: ['atk_', 'enerRech_'],
        paths: members.map(() => ['basic', 'enerRech_']),
        members: [...members],
      },
      'kqms'
    )
  }
  const settling = createKqmRunSettling(
    {
      calculator: { value: {} },
      calculatorOn: () => undefined,
      optimized: members.map((characterKey) => ({ characterKey })),
    } as unknown as Parts[0],
    {
      builds,
      filtersFor: (state: Team): Partial<Record<CharacterKey, StatFilters>> =>
        Object.fromEntries(
          members.map((ck) => [
            ck,
            {
              [JSON.stringify(['basic', 'enerRech_'])]: [
                { value: 100 * needOf(ck, state), disabled: false },
              ],
            },
          ])
        ),
      keptMembers: new Set(kept),
      refitted: undefined,
    } as unknown as Parts[1],
    {
      descent: { rounds: 0, changes: 0 },
      lastChange: {},
      ownPlays: {
        of: async () => undefined,
        playAlike: (
          _: CharacterKey,
          own: KqmBuild,
          build: KqmBuild,
          roughly?: Roughly
        ) => !!roughly || sameSets(own, build),
        factor: () => 0.9,
      },
      problemFor: async (ck: CharacterKey, _: unknown, state: Team) =>
        problemOf(ck, state),
      // (the most ATK that meets the member's own need, with no less CRIT than it had)
      searchArtifacts: async (ck: CharacterKey, _: unknown, state: Team) => {
        searched.push(ck)
        const problem = problemOf(ck, state)
        const crit = critOf(state[ck]!)
        const found = (['atk_', 'critRate_'] as const).flatMap((circlet) => {
          const needed = crit - critOf(buildOf(ck, {}, circlet))
          const critRate_ = Math.max(0, Math.ceil(needed - 1e-9))
          if (critRate_ > (circlet === 'atk_' ? 10 : 8)) return []
          const enerRech_ = Math.min(
            ROLLS - critRate_,
            Math.max(0, Math.ceil((needOf(ck, state) - bare) / er - 1e-9))
          )
          const atk_ = ROLLS - critRate_ - enerRech_
          const build = buildOf(ck, { critRate_, enerRech_, atk_ }, circlet)
          return { build, problem, score: scoreOf(problem, kqmValues(build)) }
        })
        return found.sort((a, b) => b.score.total - a.score.total).slice(0, 1)
      },
      settled: {},
    } as unknown as Parts[2]
  )
  /** The holder with these rolls and another weapon, as a search finds it */
  const other = (rolls: KqmBuild['rolls']) => {
    const weapon = { key: 'FavoniusSword' as const, refinement: 5 as const }
    const build = { ...buildOf(holder, rolls), weapon }
    const problem = problemOf(holder, { ...builds, [holder]: build })
    return { build, problem, score: scoreOf(problem, kqmValues(build)) }
  }
  return { builds, other, searched, settling }
}

describe('a team settled for the Energy its Favonius gives', () => {
  it('gives the holder CRIT Rate that spares a teammate more than it costs', async () => {
    const { builds, settling } = teamOf(
      {
        [holder]: { critRate_: 0, enerRech_: 0, atk_: 20 },
        [mate]: { critRate_: 0, enerRech_: 4, atk_: 16 },
      },
      {}
    )
    expect(await settling.tuneCrit()).toBe(true)
    expect(builds[holder]!.rolls).toMatchObject({ critRate_: 8, atk_: 12 })
    expect(builds[mate]!.rolls).toMatchObject({ enerRech_: 0, atk_: 20 })
    expect(await settling.shortErMembers(builds)).toEqual([])
    expect(await settling.tuneCrit()).toBe(false)
  })

  it('takes some of it back where a teammate makes up for it at less cost', async () => {
    const { builds, settling } = teamOf(
      {
        [holder]: { critRate_: 8, enerRech_: 0, atk_: 12 },
        [mate]: { critRate_: 0, enerRech_: 0, atk_: 20 },
      },
      { worth: [3, 1], mateNeeds: 3 }
    )
    expect(await settling.tuneCrit()).toBe(true)
    // (6 are enough for the teammate as it is; each two fewer cost it one roll and give two)
    expect(builds[holder]!.rolls).toMatchObject({ critRate_: 0, atk_: 20 })
    expect(builds[mate]!.rolls).toMatchObject({ enerRech_: 3, atk_: 17 })
  })

  it('goes through every CRIT Rate its artifacts can have, a circlet of it off too', async () => {
    const worn = {
      [holder]: { critRate_: 3, enerRech_: 0, atk_: 17 },
      [mate]: { critRate_: 0, enerRech_: 0, atk_: 20 },
    }
    // (12.4 rolls of CRIT with the circlet: only 10 without it cost the teammate one roll and give
    // the holder more than that)
    const { builds, settling } = teamOf(worn, {
      worth: [1, 2.2],
      mateNeeds: 6,
      circlet: 'critRate_',
    })
    expect(await settling.tuneCrit()).toBe(true)
    expect(builds[holder]!.mains.circlet).toBe('atk_')
    expect(builds[holder]!.rolls).toMatchObject({ critRate_: 10, atk_: 10 })
    expect(builds[mate]!.rolls).toMatchObject({ enerRech_: 1, atk_: 19 })
  })

  it('tries all the CRIT Rate it can have where a teammate’s sets may change too', async () => {
    // (16 rolls of CRIT spare the teammate less than a whole one)
    const { builds, searched, settling } = teamOf(
      {
        [holder]: { critRate_: 0, enerRech_: 0, atk_: 20 },
        [mate]: { critRate_: 0, enerRech_: 4, atk_: 16 },
      },
      { perCrit: 0.05 }
    )
    await settling.withCritTuned(builds)
    expect(searched).toEqual([])
    await settling.withCritTuned(builds, { freely: true })
    expect(searched).toEqual([holder, mate])
  })

  it('leaves the holder as it is where its own damage is worth as much', async () => {
    const worn = {
      [holder]: { critRate_: 0, enerRech_: 0, atk_: 20 },
      [mate]: { critRate_: 0, enerRech_: 4, atk_: 16 },
    }
    const even = teamOf(worn, { worth: [1, 1] })
    expect(await even.settling.tuneCrit()).toBe(false)
    expect(even.builds[holder]!.rolls).toBe(worn[holder])
    const locked = teamOf(worn, { kept: [holder] })
    expect(await locked.settling.tuneCrit()).toBe(false)
  })

  it('has whoever is short make up for it, a holder’s CRIT where that is not enough', async () => {
    const worn = {
      [holder]: { critRate_: 0, enerRech_: 0, atk_: 20 },
      [mate]: { critRate_: 0, enerRech_: 2, atk_: 18 },
    }
    const own = teamOf(worn, { worth: [3, 1] })
    expect(await own.settling.shortErMembers(own.builds)).toEqual([mate])
    expect(await own.settling.settleShort()).toEqual([])
    expect(own.builds[holder]!.rolls).toBe(worn[holder])
    expect(own.builds[mate]!.rolls).toMatchObject({ enerRech_: 4, atk_: 16 })

    // (more than the teammate's artifacts can hold)
    const both = teamOf(worn, { worth: [3, 1], mateNeeds: 24 })
    expect(await both.settling.settleShort()).toEqual([])
    expect(both.builds[holder]!.rolls.critRate_).toBe(8)
    expect(both.builds[mate]!.rolls).toMatchObject({ enerRech_: 20, atk_: 0 })
  })
})

describe('the teammates settled for a build', () => {
  // (4 CRIT rolls leave the teammate 2 of Energy Recharge to find, which it has)
  const worn = {
    [holder]: { critRate_: 4, enerRech_: 0, atk_: 16 },
    [mate]: { critRate_: 0, enerRech_: 2, atk_: 18 },
  }
  it('are searched again where their Energy moves by a roll', async () => {
    const { builds, other, searched, settling } = teamOf(worn, {})
    const settledFor = async (critRate_: number) => {
      const found = other({ critRate_, enerRech_: 0, atk_: 20 - critRate_ })
      const settled = await settling.settleTeammates(
        holder,
        found.build,
        builds,
        { found }
      )
      return settled?.team[mate]?.rolls.enerRech_
    }
    // (half a roll to spare)
    expect(await settledFor(5)).toBeUndefined()
    expect(searched).toEqual([])
    expect(await settledFor(6)).toBe(1)
    expect(await settledFor(3)).toBe(3)
    expect(searched).toEqual([mate, mate])
  })

  it('are searched again for the CRIT of a holder who keeps its weapon', async () => {
    const { builds, searched, settling } = teamOf(worn, {})
    const settledFor = async (critRate_: number) => {
      const rolls = { critRate_, enerRech_: 0, atk_: 20 - critRate_ }
      const build = { ...builds[holder]!, rolls }
      const settled = await settling.settleTeammates(holder, build, builds)
      return settled?.team[mate]?.rolls.enerRech_
    }
    expect(await settledFor(4)).toBeUndefined()
    expect(searched).toEqual([])
    expect(await settledFor(3)).toBe(3)
    // (without a Favonius its CRIT gives nobody Energy)
    builds[holder]!.weapon = { key: 'IronSting', refinement: 5 }
    expect(await settledFor(3)).toBeUndefined()
    expect(searched).toEqual([mate])
  })

  it('are searched again for sets that change the rotation, a little too where it is played with them', async () => {
    const { builds, searched, settling } = teamOf(worn, { slowed: 2 })
    // (no weapon that has to do with Energy)
    builds[holder]!.weapon = { key: 'IronSting', refinement: 5 }
    const slower = { ...builds[holder]!, sets: { ViridescentVenerer: 4 } }
    const settle = (rough?: true) =>
      settling.settleTeammates(holder, slower, builds, { rough })
    expect((await settle())?.team[mate]?.rolls.enerRech_).toBe(4)
    expect(await settle(true)).toBeUndefined()
    expect(searched).toEqual([mate])
  })

  it('count a build judged roughly as its own play made of it', async () => {
    const { builds, other, settling } = teamOf(worn, {})
    const { build } = other({ critRate_: 6, enerRech_: 0, atk_: 14 })
    const settle = (rough?: true) =>
      settling.settleTeammates(holder, build, builds, { rough })
    const played = (await settle())!
    const roughly = (await settle(true))!
    expect(roughly.team).toEqual(played.team)
    expect(roughly.score.total).toBeCloseTo(0.9 * played.score.total)
  })

  it('are left as they are where the team cannot come to more by it', async () => {
    const { builds, other, searched, settling } = teamOf(worn, {})
    const than = (await settling.teamScore(builds))!
    const settledFor = (rolls: KqmBuild['rolls'], total: number) => {
      const found = other(rolls)
      return settling.settleTeammates(holder, found.build, builds, {
        found: { ...found, score: { ...found.score, total } },
        than,
      })
    }
    const less = { critRate_: 3, enerRech_: 0, atk_: 17 }
    const more = { critRate_: 6, enerRech_: 0, atk_: 14 }
    const most = { critRate_: 8, enerRech_: 0, atk_: 12 }
    // (one short of it loses damage, one with rolls to spare gains a little by each)
    expect(await settledFor(less, 0.95 * than.total)).toBeUndefined()
    expect(await settledFor(more, 0.97 * than.total)).toBeUndefined()
    expect(await settledFor(most, 0.96 * than.total)).toBeUndefined()
    expect(searched).toEqual([])
    expect(await settledFor(less, 0.99 * than.total)).toBeDefined()
    expect(await settledFor(more, 0.985 * than.total)).toBeDefined()
    expect(await settledFor(most, 0.97 * than.total)).toBeDefined()
    expect(searched).toEqual([mate, mate, mate])
  })
})
