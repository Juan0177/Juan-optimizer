import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { optionOrder } from '../kqmArtifacts'
import { runBounded } from '../kqmRunAdoption'
import { bestMissed } from '../kqmRunEnergyMoves'
import type { MemberSpace } from '../kqmSpace'
import { gainOver, memberSpace } from '../kqmSpace'
import { kqmEnergyRelief, kqmTopTeams, startBuild } from '../kqmTeam'
import type { KqmBuild, KqmResult, KqmWeapon } from '../kqmTypes'

describe("a member's KQM main stats", () => {
  it('keep every order of the slots, for a tier that rolls the pieces differently', () => {
    const { mains } = memberSpace(
      { characterKey: 'Nahida' } as TeamOptMember,
      defaultTeamOptKqm
    )
    const has = (sands: string, goblet: string, circlet: string) =>
      mains.some(
        (m) => m.sands === sands && m.goblet === goblet && m.circlet === circlet
      )
    expect(has('eleMas', 'atk_', 'critRate_')).toBe(true)
    expect(has('atk_', 'eleMas', 'critRate_')).toBe(true)
  })
})

describe("a KQM ranking's order", () => {
  it('puts the options that meet their requirements first, then the most damage', () => {
    const options = [
      { total: 300, unmet: true },
      { total: 100, unmet: false },
      { total: 200, unmet: false },
    ]
    expect(options.sort(optionOrder).map((o) => o.total)).toEqual([
      200, 100, 300,
    ])
  })
})

describe('a build the rounds missed', () => {
  it('gains when it meets more of the requirements, even with less damage', () => {
    expect(
      gainOver({ total: 95, deficit: 0 }, { total: 100, deficit: 0.2 })
    ).toBeGreaterThan(0)
    expect(
      gainOver({ total: 95, deficit: 0 }, { total: 100, deficit: 0 })
    ).toBeLessThan(0)
  })
  it('gains from a team that dealt no damage yet', () => {
    expect(gainOver({ total: 10, deficit: 0 }, { total: 0, deficit: 0 })).toBe(
      10
    )
  })
  it('is the first of the best on a tie, whatever order the searches finished in', () => {
    const build = {} as KqmBuild
    const found = [
      undefined,
      { ck: 'Nahida', build, gain: 0.2 },
      { ck: 'Yelan', build, gain: 0.2 },
      { ck: 'Bennett', build, gain: 0.1 },
    ] as const
    expect(bestMissed(found)?.ck).toBe('Nahida')
  })
  it('bounds concurrent adoption searches while preserving task order', async () => {
    let active = 0
    let peak = 0
    const delays = [30, 5, 20, 1, 10]
    const out = await runBounded(
      delays.map((ms, i) => async () => {
        active++
        if (active > peak) peak = active
        await new Promise((r) => setTimeout(r, ms))
        active--
        return i
      }),
      2
    )
    expect(peak).toBeLessThanOrEqual(2)
    expect(out).toEqual([0, 1, 2, 3, 4])
  })
})

describe("KQM's Energy Recharge relief", () => {
  it('counts a weapon two members wield for each of them', () => {
    const kqm = { weaponEnergy: { FavoniusSword: { Bennett: 10 } } }
    expect(
      kqmEnergyRelief(['FavoniusSword', 'FavoniusSword'], {
        kqm: kqm as TeamOpt['kqm'],
      })
    ).toEqual({ Bennett: 20 })
  })
})

describe('one-copy weapons', () => {
  const blade = { key: 'ExaiphanesBlade', refinement: 1 } as KqmWeapon
  const sting = { key: 'IronSting', refinement: 5 } as KqmWeapon
  it('start with the members before it holding one: the next takes another', () => {
    const space = {
      weapons: [blade, sting],
      four: [],
      two: [],
      mains: [{ sands: 'atk_', goblet: 'atk_', circlet: 'critRate_' }],
    } as unknown as MemberSpace
    expect(startBuild(space, 'kqms').weapon).toBe(blade)
    expect(startBuild(space, 'kqms', new Set([blade.key])).weapon).toBe(sting)
  })
  it('handed over are among the top teams, with the holder on its other weapon', () => {
    const result = {
      optimized: ['KamisatoAyaka', 'TravelerAnemo'],
      builds: {
        KamisatoAyaka: { weapon: blade, sets: { GladiatorsFinale: 4 } },
        TravelerAnemo: { weapon: sting, sets: { ViridescentVenerer: 4 } },
      },
      rankings: {
        TravelerAnemo: {
          sets: [],
          weapons: [
            {
              weapon: blade,
              sets: { ViridescentVenerer: 4 },
              total: 120,
              unmet: false,
              takenFrom: 'KamisatoAyaka',
              team: {
                KamisatoAyaka: { weapon: sting, sets: { GladiatorsFinale: 4 } },
              },
            },
          ],
        },
      },
      after: { total: 100 },
    } as unknown as KqmResult
    const [, swap] = kqmTopTeams(result)
    expect(swap?.builds.TravelerAnemo?.weapon).toBe(blade)
    expect(swap?.builds.KamisatoAyaka?.weapon).toBe(sting)
  })
})
