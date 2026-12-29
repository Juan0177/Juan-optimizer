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
export const setOf = ({ setKey }: Pick<ICachedArtifact, 'setKey'>) =>
  (sets as readonly ArtifactSetKey[]).indexOf(setKey)

export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * `setAt`: the set of a slot's piece `i`. `alike`: every piece has a good main stat and all the others,
 * each within this share of the usual
 */
export function inventory(
  seed: number,
  perSlot = 8,
  {
    setAt,
    alike,
  }: { setAt?: (i: number) => ArtifactSetKey; alike?: number } = {}
): Art[] {
  const rand = random(seed)
  const more = (...mains: string[]) => (alike === undefined ? mains : [])
  const mains = {
    flower: ['hp'],
    plume: ['atk'],
    sands: ['atk_', 'er', ...more('em')],
    goblet: ['dmg_', ...more('atk_', 'em')],
    circlet: ['cr', 'cd', ...more('atk_')],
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
        if (key === mainStatKey) continue
        else if (alike !== undefined)
          stats[key] = most[key] * 0.2 * (1 + alike * (2 * rand() - 1))
        else if (rand() < 0.6) stats[key] = most[key] * 0.45 * rand()
      const setKey = setAt?.(i) ?? pick(sets)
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

/** Goes through every build that meets the requirements and set rules */
function eachBuild(
  { arts, objective, constraints, rules }: SearchProblem,
  visit: (value: number, build: readonly Art[]) => void
) {
  const bySlot = allArtifactSlotKeys
    .map((slot) => arts.filter((a) => a.slotKey === slot) as Art[])
    .filter((slot) => slot.length)
  const compute = precompute(
    [objective, ...constraints.map((c) => c.value)] as OptNode[],
    {},
    (read) => read.path[1],
    bySlot.length
  )
  const setKeys = [...new Set(arts.map((a) => a.setKey))]
  const allowed = rules?.(setKeys)
  const go = (i: number, build: Art[]) => {
    if (i < bySlot.length) {
      for (const art of bySlot[i]) go(i + 1, [...build, art])
      return
    }
    const [value, ...reached] = compute(
      build.map((a) => ({ values: a.stats })) as never
    )
    if (constraints.some((c, j) => !(reached[j] >= c.min))) return
    if (allowed && !allowed(build.map((a) => setKeys.indexOf(a.setKey)))) return
    visit(value, build)
  }
  go(0, [])
}
/** The best of every build (that meets the requirements and set rules), and how many do */
export function bestOf(problem: SearchProblem) {
  let best = Number.NEGATIVE_INFINITY
  let met = 0
  eachBuild(problem, (value) => {
    met++
    best = Math.max(best, value)
  })
  return { best, met }
}
/** The best of the builds of each choice of sets (`choiceOf` a build, if it is one), the best first */
export function bestOfEach(
  problem: SearchProblem,
  choiceOf: (build: readonly Art[]) => string | undefined
) {
  const best = new Map<string, number>()
  eachBuild(problem, (value, build) => {
    const choice = choiceOf(build)
    if (choice !== undefined && !(best.get(choice)! >= value))
      best.set(choice, value)
  })
  return [...best]
    .map(([choice, value]) => ({ choice, value }))
    .sort((a, b) => b.value - a.value)
}
export const countOf = (
  arts: readonly ICachedArtifact[],
  set: ArtifactSetKey
) => arts.filter((a) => a.setKey === set).length
