import { describe, expect, it } from 'vitest'
import { twoPieceClasses, weaponScreen } from '../kqmSearchSizes'

const weapon = (key: string) => ({ key, refinement: 1 })
const score = (total: number, deficit = 0) => ({ total, deficit })

describe('the weapon screen a run settles by', () => {
  it("ranks a weapon by its best build found, not by the current artifacts' score with it", () => {
    // (an ER weapon first on the current artifacts; the other misses the ER they were built for)
    const screened = [
      { weapon: weapon('Favonius'), score: score(100) },
      { weapon: weapon('Primordial'), score: score(120, 0.2) },
    ]
    const found = [
      { build: { weapon: weapon('Primordial') }, score: score(130) },
      { build: { weapon: weapon('Favonius') }, score: score(105) },
      undefined,
    ]
    expect(weaponScreen(screened, found)).toEqual([
      { weapon: weapon('Primordial'), score: score(130) },
      { weapon: weapon('Favonius'), score: score(105) },
    ])
  })
  it('keeps the current score when no build found beats it', () => {
    const screened = [{ weapon: weapon('A'), score: score(100) }]
    expect(
      weaponScreen(screened, [
        { build: { weapon: weapon('A') }, score: score(90) },
      ])
    ).toEqual(screened)
  })
})

describe('2-piece bonuses by their worth to a member', () => {
  const pref = (k: string) => ['A', 'B', 'C', 'ER', 'ER2'].indexOf(k)
  it('by damage, alike ones in one class, when none brings it closer to a requirement', () => {
    const worth = { A: score(110), B: score(110), C: score(105) }
    const classes = twoPieceClasses(
      ['C', 'B', 'A'] as const,
      (k) => worth[k],
      score(100),
      pref
    )
    expect(classes.map((c) => c.sets)).toEqual([['A', 'B'], ['C']])
    expect(classes.every((c) => c.gains)).toBe(true)
  })
  it('a set that closes a requirement first, worth doubling though it adds no damage', () => {
    const worth = {
      A: score(110, 0.2),
      ER: score(100, 0.05),
      ER2: score(100, 0.05),
    }
    const classes = twoPieceClasses(
      ['A', 'ER', 'ER2'] as const,
      (k) => worth[k],
      score(100, 0.2),
      pref
    )
    expect(classes.map((c) => c.sets)).toEqual([['ER', 'ER2'], ['A']])
    expect(classes[0].gains).toBe(true)
  })
})
