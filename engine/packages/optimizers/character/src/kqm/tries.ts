import { allSubstatKeys } from '@genshin-optimizer/gi/consts'

/** The most tries scored at once */
export const TRIES = 64

/**
 * Many builds scored at once that differ in their substats alone: what a search for rolls tries.
 * `fix` takes the rest from a build's stats, then `score` the first `count` tries.
 */
export interface KqmTries {
  /** Each substat's column in the problem's stats, in `allSubstatKeys` order (-1: not read) */
  rows: readonly number[]
  /** Substat `r` of try `i` is at `r * TRIES + i` */
  values: Float64Array
  totals: Float64Array
  /** How far each try's requirements are from being met (see `KqmScore`) */
  deficits: Float64Array
  fix(stats: Float64Array): void
  score(count: number): void
  /** Scores one build, as the first try */
  one(stats: Float64Array): void
}

/** The first try's substats, from a build's stats */
export function setFirstTry(
  { rows, values }: Pick<KqmTries, 'rows' | 'values'>,
  stats: Float64Array
) {
  for (let row = 0; row < rows.length; row++)
    if (rows[row] >= 0) values[row * TRIES] = stats[rows[row]]
}

/** Tries scored one by one by a problem's formulas */
export function triesOf(
  columns: readonly string[],
  scoreOne: (stats: Float64Array) => { total: number; deficit: number }
): KqmTries {
  const rows = allSubstatKeys.map((key) => columns.indexOf(key))
  const values = new Float64Array(allSubstatKeys.length * TRIES)
  const totals = new Float64Array(TRIES)
  const deficits = new Float64Array(TRIES)
  let stats = new Float64Array(columns.length)
  return {
    rows,
    values,
    totals,
    deficits,
    fix(from) {
      stats = new Float64Array(from)
    },
    score(count) {
      for (let i = 0; i < count; i++) {
        rows.forEach((column, row) => {
          if (column >= 0) stats[column] = values[row * TRIES + i]
        })
        const { total, deficit } = scoreOne(stats)
        totals[i] = total
        deficits[i] = deficit
      }
    },
    one(from) {
      const { total, deficit } = scoreOne(from)
      totals[0] = total
      deficits[0] = deficit
    },
  }
}

/**
 * A search's tries, scored together once there are enough of them (or by `finish`): each has the
 * stats of `from`, but for what `set` changes before it is `add`ed
 */
export function createTryList(
  tries: KqmTries,
  /** Told each try's score, in the order they were added */
  each: (id: number, total: number, deficit: number) => void
) {
  const { rows, values, totals, deficits } = tries
  const read = rows.flatMap((column, row) => (column < 0 ? [] : row))
  /** What every try to come has of each substat (`allSubstatKeys` order), and the next one */
  const now = new Float64Array(rows.length)
  const next = new Float64Array(rows.length)
  const ids = new Int32Array(TRIES)
  /** Where the next try differs from `now` */
  const changed: number[] = []
  let waiting = 0
  const finish = () => {
    const count = waiting
    if (!count) return
    waiting = 0
    tries.score(count)
    for (let t = 0; t < count; t++) each(ids[t], totals[t], deficits[t])
  }
  const keep = (row: number, value: number) => {
    now[row] = value
    next[row] = value
  }
  /** Another build, whose stats differ from the last one's in its substats alone */
  const move = (stats: Float64Array) => {
    for (const row of read) keep(row, stats[rows[row]])
  }
  return {
    from(stats: Float64Array) {
      tries.fix(stats)
      move(stats)
    },
    move,
    keep,
    /** A substat of the next try */
    set(row: number, value: number) {
      next[row] = value
      changed.push(row)
    },
    add(id: number) {
      for (const row of read) values[row * TRIES + waiting] = next[row]
      for (const row of changed) next[row] = now[row]
      changed.length = 0
      ids[waiting++] = id
      if (waiting === TRIES) finish()
    },
    finish,
  }
}
