import { postedError } from '@genshin-optimizer/common/util'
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
interface CachedProblem {
  problem: KqmProblem
  choices?: KqmMains[]
}
const problems = new Map<string, CachedProblem>()
let mainValues: KqmMainValues = {}

function problemFor(spec: Partial<KqmProblemSpec> & { id: string }) {
  let cached = problems.get(spec.id)
  if (!cached && (spec.graph || spec.source !== undefined)) {
    cached = { problem: kqmProblem(spec as KqmProblemSpec, 'auto') }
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
      const start = performance.now()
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
        postMessage({ type: 'error', id: data.id, ...postedError(e) })
        return
      }
      const took = performance.now() - start
      postMessage({ type: 'done', id: data.id, result, took })
    }
  }
}
postMessage({ type: 'ready' })
