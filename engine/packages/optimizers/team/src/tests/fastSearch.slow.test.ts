import {
  type ArtifactSetKey,
  type ArtifactSlotKey,
  allArtifactSlotKeys,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { ArtifactsBySlot } from '@genshin-optimizer/gi/solver'
import { preprocess, solveLocal } from '@genshin-optimizer/gi/solver'
import {
  dynRead,
  frac,
  max,
  min,
  prod,
  res,
  sum,
  threshold,
} from '@genshin-optimizer/gi/wr'
import { describe, expect, it } from 'vitest'
import { fastSearch } from '../fastSearch'
import { likelyPool } from '../prefilter'

function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const sets = [
  'GladiatorsFinale',
  'WanderersTroupe',
  'NoblesseOblige',
  'ViridescentVenerer',
  'EmblemOfSeveredFate',
  'CrimsonWitchOfFlames',
  'BlizzardStrayer',
] as ArtifactSetKey[]
const [A, B, C, D, E] = sets
const r = (key: string) => dynRead(key)

type Art = ICachedArtifact & { stats: Record<string, number> }

function makeArts(rand: () => number, perSlot: number): Art[] {
  const arts: Art[] = []
  const q = (x: number) => Math.round(x * 16) / 16
  for (const slot of allArtifactSlotKeys)
    for (let i = 0; i < perSlot; i++) {
      const setKey = sets[Math.floor(rand() * sets.length)]
      const stats: Record<string, number> = { [setKey]: 1 }
      if (rand() < 0.6) stats['atk_'] = q(rand() * 0.3)
      if (rand() < 0.4) stats['atk'] = Math.round(rand() * 120)
      if (rand() < 0.55) stats['cr'] = q(rand() * 0.25)
      if (rand() < 0.55) stats['cd'] = q(rand() * 0.5)
      if (rand() < 0.45) stats['er'] = q(rand() * 0.35)
      if (rand() < 0.4) stats['em'] = Math.round(rand() * 120)
      let mainStatKey = slot === 'flower' ? 'hp' : 'atk'
      const main = (key: string, value: number) => {
        stats[key] = value
        mainStatKey = key
      }
      if (slot === 'sands')
        rand() < 0.6 ? main('atk_', 0.466) : main('er', 0.518)
      if (slot === 'goblet')
        rand() < 0.6 ? main('dmg_', 0.466) : main('atk_', 0.466)
      if (slot === 'circlet') {
        const x = rand()
        if (x < 0.35) main('cr', 0.311)
        else if (x < 0.7) main('cd', 0.622)
        else main('atk_', 0.466)
      }
      arts.push({
        id: `${slot}${i}`,
        slotKey: slot as ArtifactSlotKey,
        setKey,
        mainStatKey,
        stats,
      } as Art)
    }
  return arts
}

/**
 * A team-like formula: multiplicative damage, crit cap, 2- and 4-piece bonuses, EM, ER need.
 * `erOnly`: set E's 2-piece gives Energy Recharge and nothing else (an Emblem for a member that
 * gets no damage from its 4-piece)
 */
function formula(erOnly = false) {
  const atk = sum(
    prod(1000, sum(1, r('atk_'), threshold(r(A), 2, 0.18, 0))),
    r('atk')
  )
  const critRate = min(
    max(sum(0.05, r('cr'), threshold(r(D), 4, 0.2, 0)), 0),
    1
  )
  const critMult = sum(1, prod(critRate, sum(0.5, r('cd'))))
  const dmgBonus = sum(
    1,
    r('dmg_'),
    threshold(r(A), 4, 0.35, 0),
    threshold(r(B), 2, 0.2, 0),
    threshold(r(D), 2, 0.15, 0)
  )
  const enemyRes = res(sum(0.1, threshold(r(C), 4, -0.4, 0)))
  const reaction = prod(1500, sum(1, prod(2.78, frac(r('em'), 1400))))
  const target = sum(
    prod(atk, critMult, dmgBonus, enemyRes),
    prod(0.3, reaction)
  )
  const er = sum(
    1,
    r('er'),
    threshold(r(C), 2, 0.2, 0),
    ...(erOnly ? [threshold(r(E), 2, 0.2, 0)] : [])
  )
  return { target, er }
}

function exactBest(arts: Art[], erMin: number, erOnly = false) {
  const { target, er } = formula(erOnly)
  const keys = ['atk_', 'atk', 'cr', 'cd', 'er', 'em', 'dmg_', ...sets]
  const values = Object.fromEntries(
    allArtifactSlotKeys.map((slot) => [
      slot,
      arts
        .filter((a) => a.slotKey === slot)
        .map((a) => ({ id: a.id, set: a.setKey, values: a.stats })),
    ])
  ) as ArtifactsBySlot['values']
  const setup = preprocess({
    arts: { base: Object.fromEntries(keys.map((k) => [k, 0])), values },
    optimizationTarget: target,
    constraints: [{ value: er, min: erMin }],
    exclusion: {},
    topN: 1,
  })
  const best = solveLocal(setup, {}).builds[0]
  return best && { value: best.value, ids: best.artifactIds }
}

const SEEDS = Number(process.env['SEEDS'] ?? 40)
/** How far below the exact best the fast search's build, and the best one of the likely pieces, are on random inventories */
async function gapsOf(
  erMins: [number, number],
  erOnly = false,
  {
    seeds = SEEDS,
    perSlot = Number(process.env['PER_SLOT'] ?? 70),
  }: { seeds?: number; perSlot?: number } = {}
) {
  const fast: number[] = []
  const pool: number[] = []
  let kept = 0
  for (let seed = 1; seed <= seeds; seed++) {
    const rand = rng(seed)
    const arts = makeArts(rand, perSlot)
    const min = erMins[0] + rand() * (erMins[1] - erMins[0])
    const { target, er } = formula(erOnly)
    const problem = {
      arts,
      objective: target,
      constraints: [{ value: er, min }],
      values: (a: ICachedArtifact) => (a as Art).stats,
    }
    const found = await fastSearch(problem, undefined, true)
    const narrowed = await likelyPool(problem)
    kept += narrowed.length / arts.length / seeds
    const best = exactBest(arts, min, erOnly)?.value
    const inPool = exactBest(narrowed as Art[], min, erOnly)?.value
    if (best === undefined) {
      expect(found?.feasible).toBe(false)
      expect(inPool).toBeUndefined()
      continue
    }
    fast.push(found?.feasible ? (best - found.value) / best : 1)
    pool.push(inPool === undefined ? 1 : (best - inPool) / best)
  }
  const missed = (gaps: number[]) => gaps.filter((g) => g > 1e-9).length
  const worst = (gaps: number[]) => Math.max(0, ...gaps)
  console.log(
    `The fast search missed ${missed(fast)}/${fast.length}, worst ${(worst(fast) * 100).toFixed(3)}%; the likely pieces (${(kept * 100).toFixed(0)}% of the artifacts) ${missed(pool)}/${pool.length}, worst ${(worst(pool) * 100).toFixed(3)}%`
  )
  return { fast, pool, missed, worst }
}
describe('the fast search and the likely pieces', () => {
  it('finds the best build, and keeps its pieces', async () => {
    const { fast, pool, missed, worst } = await gapsOf([1.2, 1.8])
    expect(missed(fast)).toBe(0)
    expect(missed(pool)).toBeLessThanOrEqual(Math.ceil(pool.length * 0.05))
    expect(worst(pool)).toBeLessThan(0.01)
  }, 600_000)

  it('keeps a 2-piece set that gives a requirement Energy Recharge and no damage', async () => {
    // (a high requirement: seed 42 needs the set's pieces, which add no damage, to reach it)
    const { fast, pool, missed, worst } = await gapsOf([2.3, 2.7], true, {
      seeds: 50,
      perSlot: 50,
    })
    expect(missed(fast)).toBe(0)
    expect(missed(pool)).toBeLessThanOrEqual(Math.ceil(pool.length * 0.05))
    expect(worst(pool)).toBeLessThan(0.01)
  }, 600_000)
})
