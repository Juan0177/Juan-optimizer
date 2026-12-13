import type { Problem } from './kqmSpace'
import { restoreProblem } from './kqmSpace'

type Source = Pick<Problem, 'spec' | 'members' | 'paths'>

// Bytes held by a spec's formulas: its numeric graph, or the source of an older spec.
function sizeOf({ spec }: Pick<Problem, 'spec'>) {
  const { graph, source } = spec
  if (!graph) return source?.length ?? 0
  return (
    graph.ops.byteLength +
    graph.starts.byteLength +
    graph.args.byteLength +
    graph.constants.byteLength +
    graph.outputs.byteLength
  )
}

/** One play. Keep the problem id when recompiling so completed set searches still match. */
export function createProblemCache(
  compiledLimit = 48,
  sourceLimit = 384,
  sourceBytes = 4 * 1024 * 1024
) {
  const pending = new Map<string, Promise<Problem | undefined>>()
  const compiled = new Map<string, Problem | undefined>()
  const sources = new Map<string, Source>()
  let bytes = 0

  function remember(key: string, problem: Problem | undefined) {
    compiled.set(key, problem)
    if (compiled.size <= compiledLimit) return
    const oldest = compiled.keys().next().value!
    const evicted = compiled.get(oldest)
    compiled.delete(oldest)
    if (!evicted || sizeOf(evicted) > sourceBytes) return
    const { spec, paths, members } = evicted
    sources.set(oldest, { spec, paths, members })
    bytes += sizeOf(evicted)
    while (sources.size > sourceLimit || bytes > sourceBytes) {
      const id = sources.keys().next().value!
      bytes -= sizeOf(sources.get(id)!)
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
      bytes -= sizeOf(source)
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

  // Aliases point into the existing per-play budget and never hold a second copy of a graph.
  const aliases = new Map<string, string>()
  function equivalent(
    key: string,
    effective: string
  ): Promise<Source | undefined> | undefined {
    const prior = aliases.get(effective)
    if (prior && prior !== key) {
      const running = pending.get(prior)
      if (running) return running
      const hit = compiled.get(prior) ?? sources.get(prior)
      if (hit) return Promise.resolve(hit)
    }
    if (aliases.size >= sourceLimit)
      aliases.delete(aliases.keys().next().value!)
    aliases.set(effective, key)
    return undefined
  }

  return { get, equivalent }
}
