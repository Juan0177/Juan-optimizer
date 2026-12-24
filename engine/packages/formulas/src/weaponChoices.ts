import { crawlObject, layeredAssignment } from '@genshin-optimizer/common/util'
import type { ICachedWeapon } from '@genshin-optimizer/gi/db'
import type {
  AnyNode,
  Data,
  NumNode,
  ReadNode,
  StrNode,
} from '@genshin-optimizer/gi/wr'
import { constant, threshold } from '@genshin-optimizer/gi/wr'
import { weaponData } from './registry'

/** A weapon a member may hold */
export interface WeaponChoice {
  weapon: ICachedWeapon
  /** 1 while the member holds it, 0 otherwise */
  held: ReadNode<number>
}

const isNode = (x: unknown) => !!(x as AnyNode | undefined)?.operation

/** A weapon's sheet with what it reads of the weapon itself (its level, its refinement) filled in */
function filledSheet({ weapon }: WeaponChoice): Data | undefined {
  const sheet = weaponData(weapon.key)
  if (!sheet) return undefined
  const own = (sheet['weapon'] ?? {}) as unknown as Record<string, AnyNode>
  const known: Record<string, AnyNode> = {
    lvl: constant(weapon.level),
    asc: constant(weapon.ascension),
    refinement: constant(weapon.refinement),
  }
  const filled = new Map<AnyNode, AnyNode>()
  const fillData = (data: Data): Data => {
    const result = {}
    crawlObject(data, [], isNode, (node: AnyNode, path) =>
      layeredAssignment(result, path, fill(node))
    )
    return result
  }
  const fill = (node: AnyNode): AnyNode => {
    let result = filled.get(node)
    if (result) return result
    if (node.operation === 'read') {
      const [root, name] = node.path
      const value = root === 'weapon' ? (known[name] ?? own[name]) : undefined
      result = value ? fill(value) : node
    } else {
      const operands = (node.operands as readonly AnyNode[]).map(fill)
      result = {
        ...node,
        operands,
        ...(node.operation === 'lookup' && {
          table: Object.fromEntries(
            Object.entries(node.table).map(([k, v]) => [k, fill(v)])
          ),
        }),
        ...(node.operation === 'data' && { data: fillData(node.data) }),
      } as AnyNode
    }
    filled.set(node, result)
    return result
  }
  return fillData(sheet)
}

/**
 * The sheet of a member that may hold any of these weapons: each one's effects count while its
 * `held` is 1. The same as the held weapon's own sheet with its level and refinement.
 */
export function weaponChoicesData(choices: readonly WeaponChoice[]): Data {
  const at = new Map<string, { path: string[]; nodes: AnyNode[] }>()
  for (const choice of choices) {
    const sheet = filledSheet(choice)
    if (!sheet) continue
    const { weapon, held } = choice
    const { lvl, asc, refinement } = {
      lvl: constant(weapon.level),
      asc: constant(weapon.ascension),
      refinement: constant(weapon.refinement),
    }
    crawlObject(
      { ...sheet, weapon: { ...sheet['weapon'], lvl, asc, refinement } },
      [],
      isNode,
      (node: AnyNode, path) => {
        const key = path.join('\n')
        const entry = at.get(key) ?? { path: [...path], nodes: [] }
        at.set(key, entry)
        entry.nodes.push(
          isText(path)
            ? threshold(held, 1, node as StrNode, constant(undefined))
            : threshold(held, 1, node as NumNode, 0)
        )
      }
    )
  }
  const result = {}
  for (const { path, nodes } of at.values())
    layeredAssignment(
      result,
      path,
      nodes.length === 1
        ? nodes[0]
        : { operation: isText(path) ? 'small' : 'add', operands: nodes }
    )
  return result
}

/** Whether what sheets set at `path` is a text (a weapon's key, who gives a buff), not a number */
const isText = (path: readonly string[]) =>
  path[0] === 'weapon'
    ? path[1] === 'key' || path[1] === 'type'
    : path.includes('nonStacking')
