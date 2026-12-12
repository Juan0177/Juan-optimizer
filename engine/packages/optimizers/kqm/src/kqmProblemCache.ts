import type { Problem } from './kqmSpace'
import { restoreProblem } from './kqmSpace'

type Source = Pick<Problem, 'spec' | 'members' | 'paths'>

/** One play. Keep the problem id when recompiling so completed set searches still match. */
export function createProblemCache(
  compiledLimit = 48,
  sourceLimit = 384,
  sourceChars = 4 * 1024 * 1024
) {
  const pending = new Map<string, Promise<Problem | undefined>>()
  const compiled = new Map<string, Problem | undefined>()
  const sources = new Map<string, Source>()
  let chars = 0

  function remember(key: string, problem: Problem | undefined) {
    compiled.set(key, problem)
    if (compiled.size <= compiledLimit) return
    const oldest = compiled.keys().next().value!
    const evicted = compiled.get(oldest)
    compiled.delete(oldest)
    if (!evicted || evicted.spec.source.length > sourceChars) return
    const { spec, paths, members } = evicted
    sources.set(oldest, { spec, paths, members })
    chars += spec.source.length
    while (sources.size > sourceLimit || chars > sourceChars) {
      const id = sources.keys().next().value!
      chars -= sources.get(id)!.spec.source.length
      sources.delete(id)
    }
  }

  function get(key: string, build: () => Promise<Problem | undefined>) {
    const running = pending.get(key)
    if (running) return running
    if (compiled.has(key)) {
      const hit = compiled.get(key)
      compiled.delete(key)
      compiled.set(key, hit)
      return Promise.resolve(hit)
    }
    const source = sources.get(key)
    if (source) {
      sources.delete(key)
      chars -= source.spec.source.length
      const hit = restoreProblem(source)
      remember(key, hit)
      return Promise.resolve(hit)
    }
    const started = build()
    pending.set(key, started)
    started.then(
      (problem) => {
        pending.delete(key)
        remember(key, problem)
      },
      () => pending.delete(key)
    )
    return started
  }

  return { get }
}
