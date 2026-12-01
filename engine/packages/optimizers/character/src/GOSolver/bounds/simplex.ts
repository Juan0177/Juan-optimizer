// Matrix convention is row-major, indexed A_{ij} = A[i][j]
export type Pivot = { i: number; j: number }

export const zero = 1e-8

/** Checks that all constraints are satisfied (Ax <= b) */
export function isFeasible(Ab: number[][], x: number[]): boolean {
  const b = x.length
  return Ab.every(
    (row) => x.reduce((tot, xi, i) => tot + xi * row[i], 0) <= row[b] + zero
  )
}

/** Standard `pivot` operation on LPs */
export function pivotInplace(A: number[][], { i, j }: Pivot) {
  const Aij = A[i][j]
  for (let h = 0; h < A.length; h++) {
    if (h === i) continue
    for (let k = 0; k < A[0].length; k++) {
      if (k === j) continue
      A[h][k] -= (A[i][k] * A[h][j]) / Aij
    }
  }
  for (let h = 0; h < A.length; h++) {
    if (h === i) continue
    A[h][j] = -A[h][j] / Aij
  }
  for (let k = 0; k < A[0].length; k++) {
    if (k === j) continue
    A[i][k] = A[i][k] / Aij
  }
  A[i][j] = 1 / Aij
}
