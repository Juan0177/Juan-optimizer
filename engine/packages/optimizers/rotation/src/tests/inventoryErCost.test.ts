import type { ArtifactSetKey, ArtifactSlotKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import type { ErStep, InventoryErJob } from '../inventoryErCost'
import { inventoryErSteps } from '../inventoryErCost'

type Stats = { er?: number; atk?: number }
const stats = new Map<string, Stats>()
let ids = 0
const piece = (
  slotKey: ArtifactSlotKey,
  setKey: ArtifactSetKey,
  own: Stats
): ICachedArtifact => {
  const id = `art${ids++}`
  stats.set(id, own)
  return { id, slotKey, setKey } as ICachedArtifact
}
const valuesOf = (art: ICachedArtifact) => {
  const { er = 0, atk = 0 } = stats.get(art.id)!
  return { [art.setKey]: 1, enerRech_: er / 100, atk_: atk / 100 }
}

/** What the sets of a build add: ATK as % points, and Energy Recharge */
const BONUSES: [string, number, { atk: number; er: number }][] = [
  ['GladiatorsFinale', 4, { atk: 60, er: 0 }],
  ['GladiatorsFinale', 2, { atk: 15, er: 0 }],
  ['EmblemOfSeveredFate', 2, { atk: 0, er: 20 }],
  ['NoblesseOblige', 2, { atk: 8, er: 0 }],
]
/** 10 damage for each % of ATK, 100% Energy Recharge without any */
const worthOf: InventoryErJob['worthOf'] = (pieces) => {
  const sum = (key: string) =>
    pieces.reduce((n, values) => n + (values[key] ?? 0), 0)
  let atk = sum('atk_') * 100
  let er = 100 + sum('enerRech_') * 100
  for (const [set, count, adds] of BONUSES)
    if (sum(set) >= count) {
      atk += adds.atk
      er += adds.er
    }
  return { damage: 1000 + atk * 10, er: Math.round(er * 1e6) / 1e6 }
}

const costAt = (steps: readonly ErStep[], need: number) =>
  steps.find(({ er }) => er >= need)?.cost ?? Number.POSITIVE_INFINITY

/** Every build there is */
function* builds(pool: readonly ICachedArtifact[]) {
  const [a, b, c, d, e] = allArtifactSlotKeys.map((slot) =>
    pool.filter((art) => art.slotKey === slot)
  )
  for (const v of a)
    for (const w of b)
      for (const x of c)
        for (const y of d) for (const z of e) yield [v, w, x, y, z]
}

/** Some pieces a slot, made with a simple generator that always gives the same ones */
function inventory(
  seed: number,
  sets = ['GladiatorsFinale', 'EmblemOfSeveredFate', 'NoblesseOblige'],
  each = 4
) {
  let state = seed
  const next = (most: number) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff
    return state % most
  }
  return allArtifactSlotKeys.flatMap((slot) =>
    Array.from({ length: each }, () =>
      piece(slot, sets[next(sets.length)] as ArtifactSetKey, {
        er: next(4) * 6,
        atk: 4 + next(30),
      })
    )
  )
}

/** Four pieces of one set, or five */
const isFour = (arts: readonly ICachedArtifact[]) =>
  arts.some(
    ({ setKey }) => arts.filter((art) => art.setKey === setKey).length >= 4
  )

describe('what Energy Recharge costs with the artifacts there are', () => {
  it.each([3, 14, 159, 2653])(
    'as the best of all builds tells (inventory %i)',
    (seed) => {
      const pool = inventory(seed)
      const all = [...builds(pool)].map((arts) => worthOf(arts.map(valuesOf)))
      const most = Math.max(...all.map(({ er }) => er))
      const best = Math.max(...all.map(({ damage }) => damage))
      const own = [...builds(pool)].find(
        (arts) => worthOf(arts.map(valuesOf)).damage === best
      )!
      const steps = inventoryErSteps({
        own,
        pool,
        valuesOf,
        worthOf,
        isAllowed: () => true,
      })
      expect(steps[0].cost).toBe(0)
      for (let need = 100; need <= most; need++) {
        const exact =
          best -
          Math.max(
            ...all.filter(({ er }) => er >= need).map(({ damage }) => damage)
          )
        expect(costAt(steps, need)).toBeCloseTo(exact, 6)
      }
      expect(costAt(steps, most + 1)).toBe(Number.POSITIVE_INFINITY)
    }
  )

  it('more at once where a build has to give up its set', () => {
    const own = allArtifactSlotKeys.map((slot) =>
      piece(slot, 'GladiatorsFinale', { atk: 20, er: 5 })
    )
    // (one of its set with more Energy Recharge, and one of no set in another slot)
    const more = piece('sands', 'GladiatorsFinale', { atk: 14, er: 30 })
    const off = [
      piece('goblet', 'NoblesseOblige', { atk: 19, er: 25 }),
      piece('circlet', 'NoblesseOblige', { atk: 19, er: 25 }),
    ]
    const steps = inventoryErSteps({
      own,
      pool: [...own, more, ...off],
      valuesOf,
      worthOf,
      isAllowed: () => true,
    })
    expect(costAt(steps, 125)).toBe(0)
    // (any one piece may be of another set)
    expect(costAt(steps, 145)).toBeCloseTo(10)
    expect(costAt(steps, 170)).toBeCloseTo(70)
    // (two may not: 8% ATK for the other two instead of 60%)
    expect(costAt(steps, 171)).toBeCloseTo(600)
  })

  it.each([1, 11, 42])(
    'with five different sets too, where two of one are not allowed (inventory %i)',
    (seed) => {
      const sets = ['GladiatorsFinale', 'EmblemOfSeveredFate', 'NoblesseOblige']
      const others = ['Instructor', 'Berserker', 'TheExile', 'WanderersTroupe']
      const pool = inventory(seed, [...sets, ...others], 7)
      const isAllowed = (arts: readonly ICachedArtifact[]) => {
        const { size } = new Set(arts.map((art) => art.setKey))
        return size === 5 || size === 1 || isFour(arts)
      }
      const all = [...builds(pool)].filter(isAllowed)
      const worths = all.map((arts) => worthOf(arts.map(valuesOf)))
      const best = Math.max(...worths.map(({ damage }) => damage))
      const steps = inventoryErSteps({
        own: all[worths.findIndex(({ damage }) => damage === best)],
        pool,
        valuesOf,
        worthOf,
        isAllowed,
      })
      const most = Math.max(...worths.map(({ er }) => er))
      expect(steps.at(-1)!.er).toBe(most)
      for (let need = 100; need <= most; need++) {
        const left = worths.filter(({ er }) => er >= need)
        const exact = best - Math.max(...left.map(({ damage }) => damage))
        // (about: not all the sets a build could have so far are kept apart)
        expect(costAt(steps, need)).toBeGreaterThanOrEqual(exact - 1e-6)
        expect(costAt(steps, need)).toBeLessThanOrEqual(exact + best * 0.02)
      }
    }
  )

  it('builds its member’s set rules leave out are none', () => {
    const own = allArtifactSlotKeys.map((slot) =>
      piece(slot, 'GladiatorsFinale', { atk: 20 })
    )
    const off = allArtifactSlotKeys.map((slot) =>
      piece(slot, 'NoblesseOblige', { atk: 10, er: 20 })
    )
    const job: InventoryErJob = {
      own,
      pool: [...own, ...off],
      valuesOf,
      worthOf,
      isAllowed: () => true,
    }
    expect(inventoryErSteps(job).at(-1)!.er).toBeCloseTo(200)
    const isWorn = (arts: readonly ICachedArtifact[]) =>
      arts.filter(({ setKey }) => setKey === 'GladiatorsFinale').length >= 4
    const kept = inventoryErSteps({ ...job, isAllowed: isWorn })
    expect(kept.map(({ er }) => Math.round(er))).toEqual([100, 120])
  })
})
