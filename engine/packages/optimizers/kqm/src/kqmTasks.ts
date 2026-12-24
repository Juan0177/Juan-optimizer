export const ADOPTION_CONCURRENCY = 4

// Tied moves must keep their original order even if a later search finishes first.
export async function runBounded<T>(
  tasks: readonly (() => Promise<T>)[],
  limit: number
): Promise<T[]> {
  const out = new Array<T>(tasks.length)
  let next = 0
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++
      try {
        out[i] = await tasks[i]()
      } catch (error) {
        next = tasks.length
        throw error
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, tasks.length) }, worker)
  )
  return out
}
