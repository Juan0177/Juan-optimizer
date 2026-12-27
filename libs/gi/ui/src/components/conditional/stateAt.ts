/**
 * What `states` has for `value`. The rotation can have a count between two of theirs (its average
 * over a character's hits, or 52 Resolve stacks): that has what the lower one gives.
 */
export function stateAt<T>(
  states: Partial<Record<string, T>>,
  value: string
): T | undefined {
  if (states[value] || !value || Number.isNaN(+value)) return states[value]
  const counts = Object.keys(states)
    .map(Number)
    .filter((count) => !Number.isNaN(count))
  const lower = counts.filter((count) => count <= +value)
  return states[lower.length ? Math.max(...lower) : Math.min(...counts)]
}
