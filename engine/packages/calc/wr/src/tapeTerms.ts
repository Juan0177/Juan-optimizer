import type { FormulaTape } from './tape'
import { tapeOperations } from './tape'

const [CONST, READ, MUL] = ['const', 'read', 'mul'].map((op) =>
  tapeOperations.indexOf(op as (typeof tapeOperations)[number])
)

/**
 * A sum of formulas (each `hits` times) with its like terms put together: products of the parts
 * that change with the reads `varies` tells of, each times one sum of all the rest. A rotation's
 * damage is hundreds of hits, but few kinds of them: they differ in what stays (their multipliers,
 * their damage bonuses) more than in the attack and CRIT they scale with.
 */
export function collectTerms(
  tape: FormulaTape,
  terms: readonly { step: number; hits: number }[],
  varies: (column: string) => boolean
): number[] {
  const { ops, starts, args } = tape
  const varying = tape.columns.map(varies)
  const changes = new Uint8Array(tape.size)
  for (let id = 0; id < changes.length; id++) {
    if (ops[id] === CONST) continue
    if (ops[id] === READ) changes[id] = varying[args[starts[id]]] ? 1 : 0
    else
      for (let i = starts[id]; i < starts[id + 1] && !changes[id]; i++)
        changes[id] = changes[args[i]]
  }
  const at = new Map<string, { factors: number[]; stays: number[] }>()
  for (const { step, hits } of terms) {
    const factors: number[] = []
    const stays = [tape.constant(hits)]
    const split = (id: number) => {
      if (!changes[id]) stays.push(id)
      else if (ops[id] !== MUL) factors.push(id)
      else for (let i = starts[id]; i < starts[id + 1]; i++) split(args[i])
    }
    split(step)
    const key = factors.sort((a, b) => a - b).join()
    const coefficient = tape.mul(...stays)
    const like = at.get(key)
    if (like) like.stays.push(coefficient)
    else at.set(key, { factors, stays: [coefficient] })
  }
  return [...at.values()].map(({ factors, stays }) =>
    tape.mul(tape.add(...stays), ...factors)
  )
}
