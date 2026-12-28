/** What a member gains when a requirement asks less of it, against every build there is */
import { defaultEnergyCalculator } from '@genshin-optimizer/engine/energy'
import { beforeEach, describe, expect, it } from 'vitest'
import { givenUp } from '../easings'
import { clearTeamOptSolveMemo } from '../solveMemo'
import { statsOfRows } from '../wearers'
import { searchParts } from './searchParts'
import type { SmallTeamOptions } from './smallTeam'
import { members, smallTeam, statFilter } from './smallTeam'

const [FLINS, INEFFA] = [0, 1]

/** A small team settled as far as moves and swaps of pieces take it */
function settled(seed: number, options: SmallTeamOptions) {
  const small = smallTeam(seed, { spare: 1, ...options })
  const { whole } = small
  const parts = searchParts(small)
  const stand = parts.createStand(
    whole.climb(whole.scoreOf(whole.from, whole.armsNow))
  )
  return { ...parts, choices: small.choices, stand }
}

/**
 * Every build of a member in the sets it wears, of the pieces its teammates (but `but`) do not:
 * its damage beside the team as it stands, and what it has of each of its requirements
 */
function buildsOf(
  { looks, ranks, stand }: ReturnType<typeof settled>,
  m: number,
  but = m
) {
  const { homes, needsOf, team } = stand
  const { look, wearer } = homes[m]
  const { from, rows: pieces, sets } = wearer
  const { a, b, n } = look.plan
  const taken = team.flatMap((build, i) => (i === m || i === but ? [] : build))
  let builds: number[][] = [[]]
  for (let s = 0; s < 5; s++) {
    const free = Array.from(
      { length: from[s + 1] - from[s] },
      (_, i) => from[s] + i
    ).filter((r) => !taken.includes(pieces[r]))
    builds = builds.flatMap((rows) => free.map((r) => [...rows, r]))
  }
  return builds.flatMap((rows) => {
    const countOf = (set: number) => rows.filter((r) => sets[r] === set).length
    if ((a >= 0 && countOf(a) < n) || (b >= 0 && countOf(b) < 2)) return []
    if (!ranks.keepsRules(wearer, rows)) return []
    const values = looks.valuesWith(wearer, look, statsOfRows(wearer, rows))
    const has = needsOf[m].map((r) => values[stand.arms.needs[r].at])
    return { damage: values[0], has, rows }
  })
}
const mostOf = (builds: readonly { damage: number }[]) =>
  Math.max(...builds.map(({ damage }) => damage))

beforeEach(() => clearTeamOptSolveMemo())

describe('what a member gains when a requirement asks less of it', () => {
  it('counts the pieces a teammate gives up at the same time', () => {
    const off: string[] = []
    let withPieces = 0
    for (let seed = 1; seed <= 12; seed++) {
      const parts = settled(seed, {
        configs: { Ineffa: { statFilters: statFilter('enerRech_', 160) } },
      })
      const { damage, homes, needsOf, spares, team } = parts.stand
      const [need] = needsOf[INEFFA]
      if (spares[need] < 0) continue
      const { min, scale } = parts.stand.arms.needs[need]
      const pieces = homes[INEFFA].wearer.rows
      const builds = buildsOf(parts, INEFFA, FLINS)
      for (const more of [0.05, 0.2]) {
        const now = spares.map((spare, r) =>
          r === need ? spare + more : spare
        )
        parts.stand.lookFor(INEFFA, now, FLINS)
        const { gain } = parts.stand.gainOf(
          INEFFA,
          now,
          givenUp(team, FLINS, [])
        )
        // (what the pieces of Flins bring as it is counts apart)
        const eased = builds.filter(({ has }) => has[0] >= min - more * scale)
        const as = builds.filter(({ has }) => has[0] >= min)
        const alone = eased.filter(
          ({ rows }) => !rows.some((r) => team[FLINS].includes(pieces[r]))
        )
        const least = Math.max(damage, mostOf(alone)) - damage
        const best = Math.max(
          least,
          mostOf(eased) - Math.max(damage, mostOf(as))
        )
        if (best > least + 0.002 * damage) withPieces++
        if (Math.abs(gain - best) > 0.002 * damage)
          off.push(`${seed}|${more}: ${gain / damage} ${best / damage}`)
      }
    }
    expect(withPieces).toBeGreaterThan(5)
    expect(off).toEqual([])
  })

  it('counts what it asks with the other weapon of a teammate', () => {
    const energyCalculator = defaultEnergyCalculator(members, 21, 'Flins')
    for (const member of Object.values(energyCalculator.members))
      member!.favoniusProcs = 3
    const off: string[] = []
    let moved = 0
    for (let seed = 1; seed <= 12; seed++) {
      const parts = settled(seed, {
        weapons: ['StaffOfHoma', 'TheWidsith', 'FavoniusCodex'],
        settings: { energySource: 'calculator', energyCalculator },
      })
      const { choices, looks, offers, stand } = parts
      const { arms, damage, homes, needsOf, spares } = stand
      if (spares.some((spare) => spare < 0)) continue
      for (const m of homes.keys())
        for (const kind of choices.choices[m]) {
          const { plan, wearer } = homes[m]
          const option = offers.optionAt(stand, m, { kind, plan })
          if (!option) continue
          const then = looks
            .valuesWith(wearer, option.look, option.stats)
            .slice()
          for (const n of homes.keys()) {
            const [need] = needsOf[n]
            if (n === m || need === undefined) continue
            const { at, min } = option.arms.needs[need]
            if (Math.abs(min / arms.needs[need].min - 1) < 0.02) continue
            const more = then[at] - homes[n].values[arms.needs[need].at]
            const met = buildsOf(parts, n).filter(
              ({ has }) => has[0] + more >= min
            )
            if (!met.length) continue
            moved++
            stand.lookFor(n, option.spares, m)
            const { gain, short } = stand.gainOf(n, option.spares)
            const best = mostOf(met) - damage
            if (short || Math.abs(gain - best) > 0.002 * damage)
              off.push(`${seed} ${m} ${n}: ${gain / damage} ${best / damage}`)
          }
        }
    }
    expect(moved).toBeGreaterThan(5)
    expect(off).toEqual([])
  })

  it('counts only builds that meet its other requirements', () => {
    const off: string[] = []
    let held = 0
    for (let seed = 1; seed <= 20; seed++) {
      const parts = settled(seed, {
        configs: {
          Ineffa: {
            statFilters: {
              ...statFilter('enerRech_', 150),
              ...statFilter('eleMas', 150),
            },
          },
        },
      })
      const { damage, needsOf, spares } = parts.stand
      const mine = needsOf[INEFFA]
      if (mine.some((r) => spares[r] < 0)) continue
      const needs = mine.map((r) => parts.stand.arms.needs[r])
      const builds = buildsOf(parts, INEFFA)
      for (const eased of mine) {
        const now = spares.map((spare, r) =>
          r === eased ? spare + 0.2 : spare
        )
        parts.stand.lookFor(INEFFA, now, FLINS)
        const { gain } = parts.stand.gainOf(INEFFA, now)
        const leastOf = (c: number) =>
          needs[c].min - (mine[c] === eased ? 0.2 * needs[c].scale : 0)
        const met = builds.filter(({ has }) =>
          has.every((value, c) => value >= leastOf(c))
        )
        const best = mostOf(met) - damage
        const alone = builds.filter(({ has }) => {
          const c = mine.indexOf(eased)
          return has[c] >= leastOf(c)
        })
        if (mostOf(alone) - damage > best + 0.01 * damage) held++
        if (Math.abs(gain - best) > 0.002 * damage)
          off.push(`${seed}|${eased}: ${gain / damage} ${best / damage}`)
      }
    }
    expect(held).toBeGreaterThan(5)
    expect(off).toEqual([])
  })
})
