/** The search for the team's weapons, sets and pieces together, against every way to give them out */

import { notEmpty } from '@genshin-optimizer/common/util'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearTeamOptSolveMemo } from '../solveMemo'
import type { TeamOptTurn } from '../solveTypes'
import { TeamOptCancelled } from '../solveTypes'
import { createTeamAuction } from '../teamAuction'
import { copyState } from '../teamState'
import type { SmallTeam, SmallTeamOptions } from './smallTeam'
import { bestTeam, members, smallTeam, statFilter } from './smallTeam'

const auctionOf = (
  { request, setup }: SmallTeam,
  more: Partial<Parameters<typeof createTeamAuction>[1]> = {}
) =>
  createTeamAuction(setup, {
    database: request.database,
    teamOpt: request.teamOpt,
    isCancelled: () => false,
    ...more,
  })
const weapons = ['StaffOfHoma', 'TheWidsith'] as const

beforeEach(() => clearTeamOptSolveMemo())
afterEach(() => vi.restoreAllMocks())

describe('the team found by giving out everything at once', () => {
  const cases: [string, SmallTeamOptions][] = [
    ['only the artifacts', {}],
    ['weapons too', { weapons }],
    [
      'an Energy Recharge requirement',
      {
        weapons,
        configs: { Ineffa: { statFilters: statFilter('enerRech_', 150) } },
      },
    ],
    [
      'a set left out',
      {
        weapons,
        configs: { Flins: { artSetExclusion: { NoblesseOblige: [2, 4] } } },
      },
    ],
    [
      'a weapon for all who want it',
      { weapons, settings: { shareWeapons: true } },
    ],
    ['a member kept', { weapons, spare: 1, settings: { keep: ['Sucrose'] } }],
  ]
  for (const [name, options] of cases)
    it(`is the best there is: ${name}`, async () => {
      const lost: string[] = []
      for (let seed = 1; seed <= 6; seed++) {
        const small = smallTeam(seed, options)
        const best = bestTeam(small)
        const found = await auctionOf(small)(copyState(small.setup.state))
        const own = found && small.setup.settledIn(found)
        // (where nothing meets the requirement, something that misses it)
        expect(best ? own?.unmet : (own?.unmet ?? {})).toEqual(
          best ? {} : expect.anything()
        )
        const off = best ? own!.total / best.value - 1 : 0
        if (Math.abs(off) > 1e-9) lost.push(`${seed}: ${off}`)
      }
      expect(lost).toEqual([])
    }, 120_000)

  it('gives each piece and each copy of a weapon to one member', async () => {
    for (let seed = 1; seed <= 4; seed++) {
      const small = smallTeam(seed, { spare: 3, weapons })
      const { database, setup } = small
      const found = (await auctionOf(small)(copyState(setup.state)))!
      const pieces = members.flatMap((key) =>
        Object.values(found.builds[key]!).filter(notEmpty)
      )
      expect(pieces.length).toBe(15)
      expect(new Set(pieces).size).toBe(15)
      const held = members.map((key) => found.weaponIds[key]!)
      expect(new Set(held).size).toBe(held.length)
      for (const id of held) expect(database.weapons.get(id)).toBeDefined()
      expect(setup.settledIn(found)!.total).toBeGreaterThanOrEqual(
        setup.settledIn(setup.state)!.total
      )
    }
  })

  it('finds as good a team from members without artifacts', async () => {
    for (let seed = 1; seed <= 4; seed++) {
      const small = smallTeam(seed, { weapons })
      const best = bestTeam(small)!
      const bare = copyState(small.setup.state)
      for (const key of members) bare.builds[key] = {} as never
      const found = await auctionOf(small)(bare)
      expect(small.setup.settledIn(found!)!.total / best.value).toBeCloseTo(
        1,
        9
      )
    }
  }, 60_000)

  it('leaves the builds and weapons of a kept member alone', async () => {
    const small = smallTeam(2, {
      spare: 3,
      weapons,
      settings: { keep: ['Sucrose'] },
    })
    const { setup } = small
    const found = (await auctionOf(small)(copyState(setup.state)))!
    expect(found.builds.Sucrose).toEqual(setup.state.builds.Sucrose)
    expect(found.weaponIds.Sucrose).toBe(setup.state.weaponIds.Sucrose)
    const kept = Object.values(setup.state.builds.Sucrose!)
    for (const key of ['Flins', 'Ineffa'] as CharacterKey[])
      for (const id of Object.values(found.builds[key]!))
        expect(kept).not.toContain(id)
  })

  it('tells of each better team as it is found', async () => {
    const small = smallTeam(3, { spare: 3, weapons })
    const totals: number[] = []
    const found = await auctionOf(small, {
      onBest: (s) => totals.push(small.setup.settledIn(s)!.total),
    })(copyState(small.setup.state))
    expect(totals.length).toBeGreaterThan(0)
    expect(small.setup.settledIn(found!)!.total).toBeGreaterThanOrEqual(
      Math.max(...totals) * (1 - 1e-9)
    )
  })

  it('says how far it is at every member, weapon and combination', async () => {
    // (a reading apart: each part of a step is told)
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 100))
    const small = smallTeam(2, { weapons })
    const steps: TeamOptTurn[] = []
    await auctionOf(small, { onStep: (turn) => void steps.push(turn) })(
      copyState(small.setup.state)
    )
    const together = steps.map((s) => s.together!)
    for (const [i, { progress, covers }] of together.entries()) {
      expect(covers).toBeGreaterThan(0)
      expect(progress).toBeGreaterThanOrEqual(i ? together[i - 1].progress : 0)
    }
    expect(together.at(-1)!.progress).toBeLessThan(1)
    const first = steps.filter((s) => s.round === 1 && !s.exchange)
    expect([...new Set(first.map((s) => s.characterKey))]).toEqual(
      small.setup.order.map((m) => m.characterKey)
    )
    const tried = first.filter(
      (s) => s.weapon && s.characterKey === small.setup.order[0].characterKey
    )
    expect(tried.map((s) => s.weapon)).toEqual(
      Array.from({ length: tried[0].weapons! }, (_, i) => i + 1)
    )
    expect(new Set(tried.map((s) => s.together!.progress)).size).toBe(
      tried.length
    )
    expect(steps.some((s) => s.exchange)).toBe(true)
  })

  it('stops when the run is cancelled', async () => {
    const small = smallTeam(1, { spare: 2, weapons })
    let asked = 0
    await expect(
      auctionOf(small, { isCancelled: () => ++asked > 3 })(
        copyState(small.setup.state)
      )
    ).rejects.toBeInstanceOf(TeamOptCancelled)
    expect(asked).toBe(4)
  })
})
