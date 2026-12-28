/** The teams about as good as the best one, for each amount of what the play answers to */
import { beforeEach, describe, expect, it } from 'vitest'
import { createNearTeams, NEAR } from '../nearTeams'
import { clearTeamOptSolveMemo } from '../solveMemo'
import { searchParts } from './searchParts'
import { smallTeam } from './smallTeam'

/** A share of the lean's table: builds this much apart are others to the play */
const STEP = 0.04
const LEAN = { at: 0, step: 0.1, gains: [0, 0, 0] }

/**
 * Of the builds Flins could wear beside the best team, those within `near` of it that do most with
 * each amount of ATK; and whether each is among the teams listed
 */
const listedOf = (seed: number, near: number) => {
  const small = smallTeam(seed, { spare: 6 })
  const { choices, whole } = small
  const { armsNow, climb, columns, isDressed, own, scoreOf } = whole
  const stat = columns.get('Flins|atk_')!
  const leans = [{ ...LEAN, from: [[stat, 1] as const] }]
  const { createStand, looks, offers, ranks, wearers } = searchParts(small)
  const best = climb(climb(scoreOf(whole.from, armsNow)))
  const stand = createStand(best)
  const teams = createNearTeams(
    { ...whole, leans },
    choices,
    wearers,
    ranks,
    looks,
    near
  )(
    stand,
    own.map((_, m) => offers.optionsOf(stand, m))
  )

  const m = own.findIndex(({ characterKey }) => characterKey === 'Flins')
  const taken = new Set(best.team.filter((_, n) => n !== m).flat())
  const { gives, slots } = own[m]
  const statOf = (piece: number) => {
    const { at, values } = gives.get(piece)!
    return values[at.indexOf(stat)] ?? 0
  }
  const most = new Map<number, { value: number; name: string }>()
  const fill = (build: readonly number[]) => {
    const slot = slots[build.length]
    if (slot) {
      for (const i of slot) if (!taken.has(i)) fill([...build, i])
      return
    }
    const team = best.team.map((worn, n) => (n === m ? build : worn))
    const { miss, value } = scoreOf(team, best.arms)
    if (miss || value < best.value * (1 - near) || !isDressed(team, m)) return
    const amount = build.reduce((sum, i) => sum + statOf(i), 0)
    const span = (LEAN.gains.length - 1) * LEAN.step
    const group = Math.round(amount / span / STEP)
    if (!(value <= (most.get(group)?.value ?? 0)))
      most.set(group, { value, name: team.join('|') })
  }
  fill([])
  const names = new Set(teams.map(({ team }) => team.join('|')))
  return {
    teams,
    best,
    lists: [...most.values()].map((x) => names.has(x.name)),
  }
}

beforeEach(() => clearTeamOptSolveMemo())

describe('teams about as good as the best', () => {
  it('have the best build for each amount of what the play reads', () => {
    let groups = 0
    for (let seed = 1; seed <= 12; seed++) {
      const { lists } = listedOf(seed, NEAR)
      groups += lists.length
      expect([seed, lists.includes(false)]).toEqual([seed, false])
    }
    expect(groups).toBeGreaterThan(12)
  }, 60_000)

  it('are found past a CRIT Rate cap too, where the slopes at the best build are off', () => {
    for (const seed of [11, 23, 24, 37])
      expect([seed, listedOf(seed, NEAR * 3.3).lists.includes(false)]).toEqual([
        seed,
        false,
      ])
  }, 60_000)

  it('do what they are listed for, each piece on one member', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { best, teams } = listedOf(seed, NEAR)
      expect(teams.length).toBeGreaterThan(0)
      for (const { team, value } of teams) {
        expect(new Set(team.flat()).size).toBe(15)
        expect(value).toBeGreaterThan(best.value * (1 - 2 * NEAR))
      }
    }
  }, 60_000)
})
