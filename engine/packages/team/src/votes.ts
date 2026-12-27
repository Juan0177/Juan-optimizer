/** How many hits have a buff in which state ('' = off) */
export type Votes<T extends string = string> = Map<T, number>

export const vote = <T extends string>(
  votes: Votes<T>,
  value: T,
  hits: number
) => votes.set(value, (votes.get(value) ?? 0) + hits)

const isNumber = (value: string) => /^\d+(\.\d+)?$/.test(value)
const sum = (hits: Iterable<number>) => [...hits].reduce((a, b) => a + b, 0)

/**
 * The state that stands for them all: off where less than half of them have it on, else the one at
 * least half have. Where they have it in many states (Furina's Fanfare), the most common one, or of
 * numbers the closest to the average of all, off as 0
 */
export function mostOf<T extends string>(
  votes: ReadonlyMap<T, number>
): T | '' {
  const all = sum(votes.values())
  const on = [...votes].filter(([value, hits]) => value && hits)
  if (!on.length || 2 * sum(on.map(([, hits]) => hits)) < all) return ''
  const [most, hitsOfMost] = on.reduce((most, other) =>
    other[1] > most[1] ? other : most
  )
  if (2 * hitsOfMost >= all || !on.every(([value]) => isNumber(value)))
    return most
  const average = sum(on.map(([value, hits]) => Number(value) * hits)) / all
  const from = (value: T) => Math.abs(Number(value) - average)
  return on.reduce(
    (nearest, [value]) => (from(value) < from(nearest) ? value : nearest),
    most
  )
}

/** The part of them that have it in `value`, and where that stands for their average, that have it on */
export function sharesOf(votes: ReadonlyMap<string, number>, value: string) {
  const all = sum(votes.values())
  const share = (votes.get(value) ?? 0) / all
  const on = 1 - (votes.get('') ?? 0) / all
  const average = isNumber(value) && share < 0.5 && share < on
  return { share, ...(average && { on }) }
}
