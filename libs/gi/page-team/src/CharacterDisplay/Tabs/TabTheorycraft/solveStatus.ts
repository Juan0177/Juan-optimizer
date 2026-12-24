/** How far the search for the best roll distribution is */
export interface SolveStatus {
  type: 'active' | 'inactive'
  /** Distributions tried */
  tested: number
  /** Of them, the ones that miss a constraint */
  failed: number
  /** Left out without trying them */
  skipped: number
  total: number
  startTime?: number
  finishTime?: number
}

export const initialSolveStatus = (): SolveStatus => ({
  type: 'inactive',
  tested: 0,
  failed: 0,
  skipped: 0,
  total: 0,
})
