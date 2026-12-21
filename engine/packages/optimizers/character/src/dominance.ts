import type { OptNode } from '@genshin-optimizer/gi/wr'
import type { ArtifactsBySlot, MinMax } from './common.js'
import { computeFullArtRange, computeNodeRange } from './ranges.js'

const HIGHER = 1
const LOWER = 2
const BOTH = HIGHER | LOWER
const flip = (direction: number) =>
  direction === BOTH ? BOTH : BOTH ^ direction
const sign = ({ min, max }: MinMax) =>
  min >= 0 ? HIGHER : max <= 0 ? LOWER : BOTH

/** A replacement must help every use of a stat, including uses in requirements. */
export function statDirections(nodes: OptNode[], arts: ArtifactsBySlot) {
  const ranges = computeNodeRange(nodes, computeFullArtRange(arts))
  const directions = new Map<OptNode, number>()
  const keys = new Map<string, number>()
  for (const node of nodes) directions.set(node, HIGHER)
  // Reverse postorder joins all uses of a shared expression before visiting its operands.
  for (const node of [...ranges.keys()].reverse()) {
    const d = directions.get(node)!
    const send = (child: OptNode, local = HIGHER) => {
      const wanted = local === HIGHER ? d : local === LOWER ? flip(d) : BOTH
      directions.set(child, (directions.get(child) ?? 0) | wanted)
    }
    const ops = node.operands as OptNode[]
    switch (node.operation) {
      case 'read': {
        const key = node.path[1]
        keys.set(key, (keys.get(key) ?? 0) | d)
        break
      }
      case 'const':
        break
      case 'res':
        send(ops[0], LOWER)
        break
      case 'mul': {
        let negative = false,
          mixed = 0
        for (const op of ops) {
          const s = sign(ranges.get(op)!)
          if (s === LOWER) negative = !negative
          if (s === BOTH) mixed++
        }
        for (const op of ops) {
          const s = sign(ranges.get(op)!)
          send(
            op,
            mixed > Number(s === BOTH)
              ? BOTH
              : negative !== (s === LOWER)
                ? LOWER
                : HIGHER
          )
        }
        break
      }
      case 'threshold': {
        const [value, limit, pass, fail] = ops
        const yes = ranges.get(pass)!,
          no = ranges.get(fail)!
        const jump =
          yes.min >= no.max ? HIGHER : yes.max <= no.min ? LOWER : BOTH
        send(value, jump)
        send(limit, flip(jump))
        send(pass)
        send(fail)
        break
      }
      case 'sum_frac': {
        const x = ranges.get(ops[0])!,
          c = ranges.get(ops[1])!
        const safe = x.min + c.min > 0 || x.max + c.max < 0
        send(ops[0], safe ? sign(c) : BOTH)
        send(ops[1], safe ? flip(sign(x)) : BOTH)
        break
      }
      case 'add':
      case 'min':
      case 'max':
        for (const op of ops) send(op)
    }
  }
  const columns: [string, number][] = []
  for (const [key, d] of keys) {
    if (d & HIGHER) columns.push([key, 1])
    if (d & LOWER) columns.push([key, -1])
  }
  return columns
}
