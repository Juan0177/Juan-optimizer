import type { KqmMains, KqmMainValues } from './pieces.js'
import type { KqmWorkerCommand, KqmWorkerReply } from './pool.js'
import type { KqmProblem, KqmProblemSpec } from './problem.js'
import { kqmProblem } from './problem.js'
import type { KqmSetSearch } from './search.js'
import { distinctMains, searchDistinctSet } from './search.js'

declare function postMessage(reply: KqmWorkerReply): void

/**
 * A KQM search worker (see `pool.ts`): searches one member's main stats and rolls for a set, with
 * the problems it was sent compiled once and kept (the most recent `PROBLEMS_KEPT`).
 */
// (a team's problem is large compiled code; workers share the page's process memory)
const PROBLEMS_KEPT = 8
/**
 * A problem's source run in parts past this size (`kqmProblem`'s inParts): a smaller one V8
 * optimizes as one function, and the parts only add their own work (12 kit-played teams of 5–54 KB:
 * 0.73–0.98x; a player's 658 played attacks, ~300 KB: 5.7x)
 */
const IN_PARTS_CHARS = 64_000
interface CachedProblem {
  problem: KqmProblem
  choices?: KqmMains[]
}
const problems = new Map<string, CachedProblem>()
let mainValues: KqmMainValues = {}

function problemFor(spec: Partial<KqmProblemSpec> & { id: string }) {
  let cached = problems.get(spec.id)
  if (!cached && spec.source !== undefined) {
    const problem = kqmProblem(
      spec as KqmProblemSpec,
      spec.source.length > IN_PARTS_CHARS
    )
    cached = { problem }
    problems.set(spec.id, cached)
    if (problems.size > PROBLEMS_KEPT)
      problems.delete(problems.keys().next().value!)
  }
  return cached
}

self.onmessage = ({ data }: MessageEvent<KqmWorkerCommand>) => {
  switch (data.type) {
    case 'init':
      mainValues = data.mainValues
      return
    case 'set': {
      let result: KqmSetSearch | undefined
      try {
        // (a problem that does not compile fails its own search, not the worker)
        const cached = problemFor(data.problem)
        if (cached && data.mains)
          cached.choices = distinctMains(cached.problem, data.mains)
        if (!cached?.choices) {
          postMessage({ type: 'missing', id: data.id })
          return
        }
        result = searchDistinctSet(
          cached.problem,
          data.sets,
          cached.choices,
          mainValues,
          data.mainsSearched,
          data.exact
        )
      } catch (e) {
        postMessage({ type: 'error', id: data.id, message: String(e) })
        return
      }
      postMessage({ type: 'done', id: data.id, result })
    }
  }
}
