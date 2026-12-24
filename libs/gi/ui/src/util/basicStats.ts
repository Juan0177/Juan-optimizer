import type { CalcResult, UIData } from '@genshin-optimizer/gi/uidata'
import type { NumNode } from '@genshin-optimizer/gi/wr'

/** A member's Basic Stats, as its page lists them (HP, ATK, ..., its element's DMG Bonus) */
export function basicStats(data: UIData): [string, CalcResult][] {
  // only the `basic` part of `getDisplay()`: the talents' damage is not needed here
  const nodes = new Map<string, NumNode>()
  for (const d of data.data) {
    const basic = (d as { display?: { basic?: Record<string, NumNode> } })
      .display?.basic
    for (const [key, node] of Object.entries(basic ?? {}))
      if (node?.operation) nodes.set(key, node)
  }
  return [...nodes].map(([key, node]) => [key, data.get(node)])
}
