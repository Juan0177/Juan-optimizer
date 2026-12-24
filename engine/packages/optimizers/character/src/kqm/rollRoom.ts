/** A piece as it holds rolls: the substats it can have (bits), its fewest lines and its rolls */
export interface PieceRoom {
  eligible: number
  lines: number
  rolls: number
}

const bitCount = (bits: number) => {
  let count = 0
  for (let left = bits; left; left &= left - 1) count++
  return count
}

/**
 * The most rolls each set of `n` substats (its bits) can have together on these pieces: a piece's
 * own, but a roll for every line it has to fill with others. As a function of the set it is
 * submodular, so placing rolls greedily within it is as good as it gets (a polymatroid), and sums
 * of whole pieces reach every corner of it.
 */
export function mostTogether(
  pieces: readonly PieceRoom[],
  n: number
): Float64Array {
  const most = new Float64Array(1 << n)
  for (let set = 1; set < most.length; set++)
    for (const { eligible, lines, rolls } of pieces) {
      const own = bitCount(set & eligible)
      if (own) most[set] += rolls - Math.max(0, lines - own)
    }
  return most
}

/** What is left of `mostTogether` as rolls are placed */
export class RollRoom {
  private left = new Float64Array(0)

  constructor(private most: Float64Array) {
    this.clear()
  }

  clear() {
    this.left = this.most.slice()
  }

  /** All of these rolls placed */
  static after(most: Float64Array, counts: ArrayLike<number>) {
    const room = new RollRoom(most)
    const held = new Float64Array(most.length)
    for (let set = 1; set < held.length; set++) {
      const low = set & -set
      held[set] = held[set ^ low] + counts[31 - Math.clz32(low)]
      room.left[set] -= held[set]
    }
    return room
  }

  /** How many more rolls a substat can take, from another (`from`) or on top of the rest */
  of(to: number, from = -1) {
    const { left } = this
    const bit = 1 << to
    const other = from < 0 ? 0 : 1 << from
    let least = Number.POSITIVE_INFINITY
    for (let set = bit; set < left.length; set = (set + 1) | bit)
      if (!(set & other) && left[set] < least) least = left[set]
    return Math.floor(least + 1e-9)
  }

  /** That many rolls more of a substat */
  add(k: number, rolls: number) {
    const { left } = this
    const bit = 1 << k
    for (let set = bit; set < left.length; set = (set + 1) | bit)
      left[set] -= rolls
  }
}
