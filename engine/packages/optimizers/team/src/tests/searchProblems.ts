/**
 * Small searches to check the fast search and the proof on: random inventories, and team-like damage
 * (products of sums, a CRIT cap, 2- and 4-piece bonuses, RES, a reaction)
 */
import type { ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import {
  dynRead,
  frac,
  max,
  min,
  precompute,
  prod,
  res,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import type { SearchProblem } from '../searchProblem'

export const sets = [
  'GladiatorsFinale',
  'WanderersTroupe',
  'NoblesseOblige',
  'EmblemOfSeveredFate',
  'BlizzardStrayer',
] as const satisfies readonly ArtifactSetKey[]
export const [gladiators, troupe, noblesse, emblem, blizzard] = sets
export const r = (key: string) => dynRead(key)

export type Art = ICachedArtifact & { stats: Record<string, number> }

export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function inventory(seed: number, perSlot = 8): Art[] {
  const rand = random(seed)
  const mains = {
    flower: ['hp'],
    plume: ['atk'],
    sands: ['atk_', 'er', 'em'],
    goblet: ['dmg_', 'atk_', 'em'],
    circlet: ['cr', 'cd', 'atk_'],
  }
  const most: Record<string, number> = {
    hp: 4780,
    atk: 311,
    atk_: 0.466,
    er: 0.518,
    em: 187,
    dmg_: 0.466,
    cr: 0.311,
    cd: 0.622,
  }
  return allArtifactSlotKeys.flatMap((slotKey) =>
    Array.from({ length: perSlot }, (_, i) => {
      const pick = <T>(list: readonly T[]) =>
        list[Math.floor(rand() * list.length)]
      const mainStatKey = pick(mains[slotKey])
      const stats: Record<string, number> = {
        [mainStatKey]: most[mainStatKey],
      }
      for (const key of ['atk_', 'atk', 'er', 'em', 'cr', 'cd'])
        if (key !== mainStatKey && rand() < 0.6)
          stats[key] = most[key] * 0.45 * rand()
      const setKey = pick(sets)
      stats[setKey] = 1
      return { id: `${slotKey}${i}`, slotKey, setKey, mainStatKey, stats }
    })
  ) as unknown as Art[]
}

export const atk = sum(
  prod(900, sum(1, r('atk_'), threshold(r(gladiators), 2, 0.18, 0))),
  r('atk')
)
export const damage = sum(
  prod(
    atk,
    sum(
      1,
      prod(
        min(max(sum(0.05, r('cr'), threshold(r(blizzard), 4, 0.2, 0)), 0), 1),
        sum(0.5, r('cd'))
      )
    ),
    sum(
      1,
      r('dmg_'),
      threshold(r(emblem), 4, 0.35, 0),
      threshold(r(blizzard), 2, 0.15, 0)
    ),
    res(sum(0.1, threshold(r(noblesse), 4, -0.4, 0)))
  ),
  prod(400, sum(1, prod(2.78, frac(r('em'), 1400))))
)
export const energy = sum(1, r('er'), threshold(r(emblem), 2, 0.2, 0))

export const problemOf = (
  arts: Art[],
  constraints: SearchProblem['constraints'] = [],
  more: Partial<SearchProblem> = {}
): SearchProblem => ({
  arts,
  objective: damage,
  constraints,
  values: (art) => (art as Art).stats,
  ...more,
})

/** The best of every build (that meets the requirements and set rules), and how many do */
export function bestOf({
  arts,
  objective,
  constraints,
  allowed,
}: SearchProblem) {
  const bySlot = allArtifactSlotKeys
    .map((slot) => arts.filter((a) => a.slotKey === slot) as Art[])
    .filter((slot) => slot.length)
  const compute = precompute(
    [objective, ...constraints.map((c) => c.value)] as OptNode[],
    {},
    (read) => read.path[1],
    bySlot.length
  )
  let best = Number.NEGATIVE_INFINITY
  let met = 0
  const go = (i: number, build: Art[]) => {
    if (i < bySlot.length) {
      for (const art of bySlot[i]) go(i + 1, [...build, art])
      return
    }
    const [value, ...reached] = compute(
      build.map((a) => ({ values: a.stats })) as never
    )
    if (constraints.some((c, j) => !(reached[j] >= c.min))) return
    if (allowed && !allowed(build)) return
    met++
    best = Math.max(best, value)
  }
  go(0, [])
  return { best, met }
}
export const countOf = (
  arts: readonly ICachedArtifact[],
  set: ArtifactSetKey
) => arts.filter((a) => a.setKey === set).length
