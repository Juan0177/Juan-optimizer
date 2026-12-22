import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { OptNode } from '@genshin-optimizer/gi/wr'
import type { TeamOptSolveInput } from './solveTypes'

/** A 53-bit string hash (cyrb53): fingerprints of formulas and artifact pools */
export function hash53(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

const nodePrints = new WeakMap<OptNode, string>()

/** A formula's fingerprint: equal formulas (same operations, constants and reads) print the same */
function nodePrint(node: OptNode): string {
  let print = nodePrints.get(node)
  if (print) return print
  switch (node.operation) {
    case 'const':
      print = `c${node.value}`
      break
    case 'read':
      print = `r${node.path.join('.')}`
      break
    default:
      print = hash53(
        `${node.operation}(${(node.operands as OptNode[]).map(nodePrint).join(',')})`
      )
  }
  nodePrints.set(node, print)
  return print
}

/**
 * Solves already done: the best build of a problem (its top 1, whatever floor it was searched
 * with), or a value its best is proven to be below (a search that found nothing above a floor).
 * Kept across runs: re-running after a small change, most members' problems are the same.
 */
export type SolveMemo = Map<
  string,
  { best?: { value: number; artifactIds: string[] }; below?: number }
>
export const solveMemo: SolveMemo = new Map()
/** The same for the drafts (`fastSearch`): near enough, not proven */
export const draftMemo: SolveMemo = new Map()

export const SOLVE_MEMO_SIZE = 400
export const DRAFT_MEMO_SIZE = 2000

/** Keeps an answer as the memo's newest, the oldest forgotten beyond `size` */
export function remember<T>(
  memo: Map<string, T>,
  key: string,
  entry: T,
  size: number
) {
  memo.delete(key)
  memo.set(key, entry)
  if (memo.size > size) memo.delete(memo.keys().next().value as string)
}

export const PROBLEM_MEMO_SIZE = 1024

export const problemMemo = new Map<
  string,
  | {
      objective: OptNode
      constraints: {
        characterKey: CharacterKey
        value: OptNode
        min: number
        path: string[]
      }[]
      unmetOthers: Set<CharacterKey>
    }
  | undefined
>()

/** Forgets every solve and compiled problem cached across runs (tests; or clean benchmarks). */
export function clearTeamOptSolveMemo() {
  solveMemo.clear()
  draftMemo.clear()
  problemMemo.clear()
}

/**
 * `input` without its floors (constraints on the objective itself, `objective ≥ x`): what a
 * problem is, whatever it must beat. And the highest of those floors.
 */
export function solveKey(input: TeamOptSolveInput): {
  key: string
  floor: number
} {
  let floor = Number.NEGATIVE_INFINITY
  const constraints: string[] = []
  for (const { value, min } of input.constraints)
    if (value === input.objective) floor = Math.max(floor, min)
    else constraints.push(`${nodePrint(value)}>=${min}`)
  const arts = input.arts
    .map((a) =>
      [
        a.id,
        a.setKey,
        a.slotKey,
        a.rarity,
        a.level,
        a.mainStatKey,
        ...a.substats.map((sub) => `${sub.key}:${sub.accurateValue}`),
      ].join('|')
    )
    .sort()
    .join(';')
  const key = [
    input.characterKey,
    nodePrint(input.objective),
    constraints.sort().join(','),
    hash53(arts),
    JSON.stringify(input.exclusion),
    input.mainStatAssumptionLevel,
  ].join('#')
  return { key, floor }
}
