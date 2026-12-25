import { analyzeFormula, analyzeKqmFormulaCore } from '../kqm/analyze.js'
import type { KqmFormulaAnalysis } from '../kqm/analyzeQuick.js'
import { analyzeQuickly } from '../kqm/analyzeQuick.js'
import type { KqmFormulaDag } from '../kqm/formulaDag.js'
import { graphOfDag } from '../kqm/formulaIR.js'

/** What is proven of a formula. The quick proof, where there is one, says all that the full one does. */
export function analyzeKqmFormula(
  dag: KqmFormulaDag,
  baseStats: Float64Array,
  rollValue: readonly number[]
): KqmFormulaAnalysis {
  const { nTerms } = dag
  const quick = analyzeQuickly(graphOfDag(dag), nTerms, rollValue)
  if (quick) {
    const none = new Float64Array(baseStats.length)
    const full = analyzeKqmFormulaCore(dag, none, rollValue, true)
    expect(quick.flatDominatedBy).toMatchObject(full.flatDominatedBy)
    if (full.critConcave) expect(quick.critConcave).toBe(true)
  }
  return analyzeFormula({ dag: () => dag, nTerms }, baseStats, rollValue)!
}
