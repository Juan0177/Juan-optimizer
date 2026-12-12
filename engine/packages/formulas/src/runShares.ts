import type { NumNode, StrNode } from '@genshin-optimizer/gi/wr'
import {
  constant,
  lookup,
  naught,
  percent,
  prod,
} from '@genshin-optimizer/gi/wr'

/** The shares a rotation run sets on some conditionals, in steps of 5% (5 … 95) */
const PERCENTS = Array.from({ length: 19 }, (_, i) => (i + 1) * 5)

/**
 * A bonus while the enemy's HP is above or below a share: on (`onState`) for the whole fight, or
 * for a share of it, '5%' … '95%' (Team optimize and KQM set it from the enemy's HP), as an
 * expected value
 */
export function enemyHpUptime(
  condNode: StrNode,
  onState: string,
  node: NumNode | number
): NumNode {
  const full = typeof node === 'number' ? constant(node) : node
  return lookup(
    condNode,
    {
      [onState]: full,
      ...Object.fromEntries(
        PERCENTS.map((p) => [`${p}%`, prod(full, constant(p / 100))])
      ),
    },
    naught
  )
}

/**
 * A share of Max HP the rotation sets as '5' … '95' (Bond of Life cleared: Finale of the Deep,
 * Flowing Purity); 0 in any other state
 */
export const maxHpShare = (condNode: StrNode) =>
  lookup(
    condNode,
    Object.fromEntries(PERCENTS.map((p) => [`${p}`, percent(p / 100)])),
    naught
  )
