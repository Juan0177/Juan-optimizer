/** Two lanes of 32 bits */
type Hash = readonly [number, number]

const turned = (x: number, by: number) => (x << by) | (x >>> (32 - by))

/** A lane with 32 more bits (MurmurHash3's steps, each lane with constants of its own) */
const first = (h: number, bits: number) =>
  (Math.imul(
    turned(
      h ^ Math.imul(turned(Math.imul(bits, 0xcc9e2d51), 15), 0x1b873593),
      13
    ),
    5
  ) +
    0xe6546b64) |
  0
const second = (h: number, bits: number) =>
  (Math.imul(
    turned(
      h ^ Math.imul(turned(Math.imul(bits, 0x239b961b), 16), 0xab0e9789),
      19
    ),
    5
  ) +
    0x561ccd1b) |
  0
/** A lane's end: each of its bits from all it took */
const finished = (h: number) => {
  let x = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35)
  return (x ^ (x >>> 16)) >>> 0
}

const NONE: Hash = [0x9e3779b9, 1]
const YES: Hash = [0x9e3779b9, 2]
const NO: Hash = [0x9e3779b9, 3]

/**
 * A hash of a value's content: the same for what JSON writes alike. A part the value holds many
 * times over (a play's buff states) is read once, so it takes a tenth of the time of its JSON.
 */
export function contentHash(value: unknown): string {
  const float = new Float64Array(1)
  const words = new Uint32Array(float.buffer)
  const known = new Map<unknown, Hash>()
  const read = (part: string | object): Hash => {
    let a = 0x3c6ef372
    let b = 0x5be0cd19
    const take = (x: number, y: number) => {
      a = first(first(a, x), y)
      b = second(second(b, x), y)
    }
    const takeHash = ([x, y]: Hash) => take(x, y)
    const takeValue = (inner: unknown) => {
      if (typeof inner !== 'number') return takeHash(hashOf(inner))
      // (-0 is 0)
      float[0] = inner + 0
      take(words[0], words[1])
    }
    if (typeof part === 'string') {
      take(1, part.length)
      for (let i = 0; i < part.length; i++) {
        const char = part.charCodeAt(i)
        a = first(a, char)
        b = second(b, char)
      }
    } else if (Array.isArray(part)) {
      take(2, part.length)
      for (const inner of part) takeValue(inner)
    } else {
      take(3, 0)
      for (const [key, inner] of Object.entries(part))
        if (inner !== undefined) {
          takeHash(hashOf(key))
          takeValue(inner)
        }
    }
    return [finished(a), finished(b)]
  }
  const hashOf = (part: unknown): Hash => {
    if (part === undefined || part === null) return NONE
    if (typeof part === 'boolean') return part ? YES : NO
    let hash = known.get(part)
    if (!hash) {
      hash = read(part as string | object)
      known.set(part, hash)
    }
    return hash
  }
  return hashOf([value])
    .map((lane) => lane.toString(36))
    .join(':')
}
